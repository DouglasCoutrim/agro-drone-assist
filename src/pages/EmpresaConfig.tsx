import { useState, useEffect, useRef } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Building2, Save, Loader2, FileText, Pencil, X, Upload, Image, Trash2, AlertTriangle, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useEmpresaConfig } from "@/hooks/useEmpresaConfig";
import { useOrganization } from "@/hooks/useOrganization";
import { IntegracoesFinanceiras } from "@/components/IntegracoesFinanceiras";
import { NfeConfigCard } from "@/components/fiscal/NfeConfigCard";
import { CommissionConfigCard } from "@/components/comissao/CommissionConfigCard";
import { HelpTooltip } from "@/components/ui/help-tooltip";
import { AiAgentConfigCard } from "@/components/ai/AiAgentConfigCard";
import { validarConfigOperacional } from "@/lib/relatorios";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageSkeleton } from "@/components/ui/content-skeleton";
import { useTabParam } from "@/hooks/useTabParam";
import { FieldError, FormErrorSummary, fieldErrorProps } from "@/components/ui/ux-feedback";
import { fieldKeyboardProps, focusFirstError } from "@/lib/ux-feedback";
import { formatCpfCnpj, formatPhone } from "@/lib/formatters";
import { validarNomeEmpresa } from "@/lib/empresa-config";

const emptyForm = {
  nome_empresa: "",
  cnpj: "",
  endereco: "",
  telefone: "",
  responsavel: "",
  logo_url: "",
  termos_servico: "",
  taxa_bancada: "",
  prazo_diagnostico: "",
  garantia: "",
};

function Field({ label, value }: { label: string; value?: string }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm">{value && value.trim() ? value : <span className="italic text-muted-foreground">Não informado</span>}</p>
    </div>
  );
}

export default function EmpresaConfig() {
  const { config, loading: configLoading, error: configError, refetch } = useEmpresaConfig();
  const { organization } = useOrganization();
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [aba, setAba] = useTabParam(["dados","termos","comissao","fiscal","pagamentos","copiloto"], "dados");
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const validacaoAtual = validarConfigOperacional(form);
  const empresaFieldErrors = {
    nome_empresa: validarNomeEmpresa(form.nome_empresa),
    taxa_bancada: validacaoAtual.ok === false && validacaoAtual.erro.startsWith("Taxa de bancada") ? validacaoAtual.erro : undefined,
    prazo_diagnostico: validacaoAtual.ok === false && validacaoAtual.erro.startsWith("Prazo de diagnóstico") ? validacaoAtual.erro : undefined,
    garantia: validacaoAtual.ok === false && validacaoAtual.erro.startsWith("Garantia") ? validacaoAtual.erro : undefined,
  };
  const empresaFieldIds = { nome_empresa: "empresa-nome", taxa_bancada: "empresa-taxa-bancada", prazo_diagnostico: "empresa-prazo-diagnostico", garantia: "empresa-garantia" } as const;
  const empresaFieldOrder = ["nome_empresa", "taxa_bancada", "prazo_diagnostico", "garantia"] as const;
  const empresaErrorCount = Object.values(empresaFieldErrors).filter(Boolean).length;

  const uploadLogo = async (file: File): Promise<string | null> => {
    if (!organization?.id) return null;
    
    setLogoUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${organization.id}/logo-${Date.now()}.${fileExt}`;
      
      const { error: uploadError } = await supabase.storage
        .from('logos')
        .upload(fileName, file, { upsert: true });
      
      if (uploadError) throw uploadError;
      
      const { data: { publicUrl } } = supabase.storage
        .from('logos')
        .getPublicUrl(fileName);
      
      return publicUrl;
    } catch (error: any) {
      toast.error("Erro ao fazer upload da logo: " + error.message);
      return null;
    } finally {
      setLogoUploading(false);
    }
  };

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (!file.type.startsWith('image/')) {
      toast.error("Por favor, selecione um arquivo de imagem.");
      return;
    }
    
    if (file.size > 2 * 1024 * 1024) {
      toast.error("A imagem deve ter no máximo 2MB.");
      return;
    }
    
    // Create preview
    const previewUrl = URL.createObjectURL(file);
    setLogoPreview(previewUrl);
    
    // Upload to Supabase
    const publicUrl = await uploadLogo(file);
    if (publicUrl) {
      setForm(prev => ({ ...prev, logo_url: publicUrl }));
    } else {
      setLogoPreview(null);
    }
  };

  const removeLogo = () => {
    setForm(prev => ({ ...prev, logo_url: "" }));
    setLogoPreview(null);
  };

  const editandoRef = useRef(false);
  useEffect(() => { editandoRef.current = isEditing; }, [isEditing]);

  useEffect(() => {
    // Recarregar a configuração não apaga o que a pessoa está digitando.
    if (editandoRef.current) return;
    setForm({
      nome_empresa: config.nome_empresa || "",
      cnpj: config.cnpj || "",
      endereco: config.endereco || "",
      telefone: config.telefone || "",
      responsavel: config.responsavel || "",
      logo_url: config.logo_url || "",
      termos_servico: config.termos_servico || "",
      taxa_bancada: config.taxa_bancada || "",
      prazo_diagnostico: config.prazo_diagnostico || "",
      garantia: config.garantia || "",
    });
    setLogoPreview(config.logo_url || null);
  }, [config]);

  const handleSave = async () => {
    if (configError) {
      toast.error("Os dados não carregaram. Tente novamente antes de salvar, para não apagar o cadastro.");
      return;
    }
    if (!organization?.id) {
      toast.error("Empresa não identificada.");
      return;
    }
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Usuário não autenticado.");

      const validacao = validarConfigOperacional(form);
      if (empresaFieldErrors.nome_empresa || validacao.ok === false) {
        setSubmitAttempted(true);
        setIsEditing(true);
        setAba("dados");
        requestAnimationFrame(() => focusFirstError(empresaFieldErrors, empresaFieldIds, empresaFieldOrder));
        return;
      }
      const payload = {
        ...form,
        ...validacao.valores,
        organization_id: organization.id,
        owner_id: user.id,
      };

      const { error } = await supabase
        .from("empresa_config" as any)
        .upsert(payload as any, { onConflict: "organization_id" });
      if (error) throw error;
      setSubmitAttempted(false);
      toast.success("Configurações da empresa salvas!");
      await refetch();
      setIsEditing(false);
    } catch (error: any) {
      toast.error("Erro ao salvar: " + (error.message || "tente novamente."));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setForm({
      nome_empresa: config.nome_empresa || "",
      cnpj: config.cnpj || "",
      endereco: config.endereco || "",
      telefone: config.telefone || "",
      responsavel: config.responsavel || "",
      logo_url: config.logo_url || "",
      termos_servico: config.termos_servico || "",
      taxa_bancada: config.taxa_bancada || "",
      prazo_diagnostico: config.prazo_diagnostico || "",
      garantia: config.garantia || "",
    });
    setLogoPreview(config.logo_url || null);
    setSubmitAttempted(false);
    setIsEditing(false);
  };

  if (configLoading) {
    return (
      <MainLayout>
        <PageSkeleton label="Carregando empresa e fiscal" />
      </MainLayout>
    );
  }

  if (configError) {
    return (
      <MainLayout>
        <div className="space-y-6">
          <PageHeader
            dataTour="empresa-page"
            title="Configurações da Empresa"
            subtitle="Dados da empresa, termos, comissão, nota fiscal e pagamentos, cada um na sua aba"
          />
          <Card className="shadow-soft max-w-2xl">
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div className="space-y-1">
                  <p className="font-medium">Os dados da empresa não carregaram</p>
                  <p className="text-sm text-muted-foreground">{configError}</p>
                  <p className="text-sm text-muted-foreground">
                    Não redigite nem salve por cima: campo vazio aqui é falha de leitura, não cadastro apagado.
                  </p>
                </div>
              </div>
              <Button className="min-h-11 gradient-primary shadow-medium" onClick={() => void refetch()}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          dataTour="empresa-page"
          title="Configurações da Empresa"
          subtitle="Dados da empresa, termos, comissão, nota fiscal e pagamentos, cada um na sua aba"
        />

        <Tabs value={aba} onValueChange={setAba} className="space-y-6">
          <TabsList className="flex h-auto flex-wrap justify-start" aria-label="Seções da empresa">
            <TabsTrigger value="dados">Dados da empresa{submitAttempted && empresaErrorCount > 0 ? ` (${empresaErrorCount} para corrigir)` : ""}</TabsTrigger>
            <TabsTrigger value="termos">Termos de serviço</TabsTrigger>
            <TabsTrigger value="comissao">Comissão</TabsTrigger>
            <TabsTrigger value="fiscal">Nota fiscal</TabsTrigger>
            <TabsTrigger value="pagamentos">Pagamentos</TabsTrigger>
            <TabsTrigger value="copiloto">Copiloto</TabsTrigger>
          </TabsList>
          <TabsContent value="dados" forceMount className="mt-0 data-[state=inactive]:hidden">
        <Card className="shadow-soft max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              Dados da Empresa
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isEditing ? (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Nome da Empresa" value={config.nome_empresa} />
                  <Field label="Responsável" value={config.responsavel} />
                  <Field label="CPF/CNPJ" value={config.cnpj} />
                  <Field label="Telefone" value={config.telefone} />
                  <div className="md:col-span-2">
                    <Field label="Endereço" value={config.endereco} />
                  </div>
                  <Field label="Taxa de Bancada" value={config.taxa_bancada} />
                  <Field label="Prazo de Diagnóstico" value={config.prazo_diagnostico} />
                  <div className="md:col-span-2">
                    <Field label="Garantia" value={config.garantia} />
                  </div>
                </div>
                {config.logo_url && (
                  <div className="p-3 border rounded-lg bg-muted/50">
                    <img
                      src={config.logo_url}
                      alt="Logotipo da empresa"
                      className="max-h-16 object-contain"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  </div>
                )}
                <Button className="gradient-primary shadow-medium" onClick={() => setIsEditing(true)}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Editar dados da empresa
                </Button>
              </>
            ) : (
              <form noValidate onSubmit={(event) => { event.preventDefault(); void handleSave(); }} className="space-y-4">
                {submitAttempted ? <FormErrorSummary errors={empresaFieldErrors} idByField={empresaFieldIds} order={empresaFieldOrder} /> : null}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="empresa-nome">Nome da Empresa *</Label>
                    <Input id="empresa-nome" {...fieldKeyboardProps("organization")} {...fieldErrorProps(submitAttempted ? empresaFieldErrors.nome_empresa : undefined, "empresa-nome-erro")}
                      value={form.nome_empresa}
                      onChange={(e) => setForm({ ...form, nome_empresa: e.target.value })}
                    />
                    <FieldError id="empresa-nome-erro" error={submitAttempted ? empresaFieldErrors.nome_empresa : undefined} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="empresa-responsavel">Responsável</Label>
                    <Input id="empresa-responsavel" {...fieldKeyboardProps("name")}
                      value={form.responsavel}
                      onChange={(e) => setForm({ ...form, responsavel: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="empresa-documento">CPF/CNPJ</Label>
                    <Input id="empresa-documento" {...fieldKeyboardProps("document")}
                      value={form.cnpj}
                      onChange={(e) => setForm({ ...form, cnpj: formatCpfCnpj(e.target.value) })}
                      placeholder="00.000.000/0000-00"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="empresa-telefone">Telefone</Label>
                    <Input id="empresa-telefone" type="tel" {...fieldKeyboardProps("phone")}
                      value={form.telefone}
                      onChange={(e) => setForm({ ...form, telefone: formatPhone(e.target.value) })}
                    />
                  </div>
                  <div className="col-span-full space-y-2">
                    <Label htmlFor="empresa-endereco">Endereço</Label>
                    <Input id="empresa-endereco" {...fieldKeyboardProps("street")}
                      value={form.endereco}
                      onChange={(e) => setForm({ ...form, endereco: e.target.value })}
                      placeholder="Rua, Nº, Cidade - UF"
                    />
                  </div>
                  <div className="col-span-full space-y-2">
                    <Label>Logo da Empresa</Label>
                    <div className="flex items-center gap-4">
                      <div className="relative">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLogoChange}
                          className="sr-only"
                          id="logo-upload"
                          disabled={logoUploading}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full"
                          onClick={() => document.getElementById('logo-upload')?.click()}
                          disabled={logoUploading}
                        >
                          {logoUploading ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="mr-2 h-4 w-4" />
                          )}
                          {logoUploading ? "Enviando..." : "Selecionar Arquivo"}
                        </Button>
                      </div>
                      {(form.logo_url || logoPreview) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={removeLogo}
                          disabled={logoUploading}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Formatos aceitos: PNG, JPG, WebP. Tamanho máximo: 2MB.
                    </p>
                    {(form.logo_url || logoPreview) && (
                      <div className="mt-2 p-3 border rounded-lg bg-muted/50">
                        <img
                          src={logoPreview || form.logo_url}
                          alt="Prévia do logotipo da empresa"
                          className="max-h-16 object-contain"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                        />
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="empresa-taxa-bancada">Taxa de Bancada</Label>
                      <HelpTooltip content="Valor cobrado para cobrir custos de diagnóstico caso o orçamento seja reprovado pelo cliente." />
                    </div>
                    <Input id="empresa-taxa-bancada" {...fieldErrorProps(submitAttempted ? empresaFieldErrors.taxa_bancada : undefined, "empresa-taxa-bancada-erro")}
                      value={form.taxa_bancada}
                      onChange={(e) => setForm({ ...form, taxa_bancada: e.target.value })}
                      placeholder="R$ 0,00"
                      inputMode="decimal"
                    />
                    <FieldError id="empresa-taxa-bancada-erro" error={submitAttempted ? empresaFieldErrors.taxa_bancada : undefined} />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="empresa-prazo-diagnostico">Prazo de Diagnóstico</Label>
                      <HelpTooltip content="Tempo médio (em dias úteis) que sua oficina leva para emitir o diagnóstico após o recebimento do equipamento." />
                    </div>
                    <Input id="empresa-prazo-diagnostico" maxLength={120} {...fieldErrorProps(submitAttempted ? empresaFieldErrors.prazo_diagnostico : undefined, "empresa-prazo-diagnostico-erro")}
                      value={form.prazo_diagnostico}
                      onChange={(e) => setForm({ ...form, prazo_diagnostico: e.target.value })}
                      placeholder="Ex: 3 dias úteis"
                    />
                    <FieldError id="empresa-prazo-diagnostico-erro" error={submitAttempted ? empresaFieldErrors.prazo_diagnostico : undefined} />
                  </div>
                  <div className="col-span-full space-y-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="empresa-garantia">Garantia</Label>
                      <HelpTooltip content="Período padrão de garantia oferecido sobre os serviços executados (não cobre mau uso, quedas ou umidade)." />
                    </div>
                    <Input id="empresa-garantia" maxLength={240} {...fieldErrorProps(submitAttempted ? empresaFieldErrors.garantia : undefined, "empresa-garantia-erro")}
                      value={form.garantia}
                      onChange={(e) => setForm({ ...form, garantia: e.target.value })}
                      placeholder="Ex: 90 dias sobre o serviço executado"
                    />
                    <FieldError id="empresa-garantia-erro" error={submitAttempted ? empresaFieldErrors.garantia : undefined} />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" className="min-h-11 gradient-primary shadow-medium" disabled={saving}>
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Salvar Configurações
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11" onClick={handleCancel} disabled={saving}>
                    <X className="mr-2 h-4 w-4" />
                    Cancelar
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

          </TabsContent>
          <TabsContent value="termos" forceMount className="mt-0 data-[state=inactive]:hidden">
        {/* Termos de Serviço */}
        <Card className="shadow-soft max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Termos de Serviço Padrão
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Este texto será enviado automaticamente via WhatsApp ao abrir uma nova OS.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isEditing ? (
              <>
                <div className="rounded-md border bg-muted/30 p-3 min-h-[120px] whitespace-pre-wrap font-mono text-xs leading-relaxed">
                  {config.termos_servico?.trim() ? config.termos_servico : <span className="italic text-muted-foreground">Não informado</span>}
                </div>
                <Button variant="outline" onClick={() => setIsEditing(true)}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Editar termos
                </Button>
              </>
            ) : (
              <form noValidate onSubmit={(event) => { event.preventDefault(); void handleSave(); }} className="space-y-4">
                {submitAttempted ? <FormErrorSummary errors={empresaFieldErrors} idByField={empresaFieldIds} order={empresaFieldOrder} /> : null}
                <Textarea id="empresa-termos" aria-label="Termos de serviço"
                  value={form.termos_servico}
                  onChange={(e) => setForm({ ...form, termos_servico: e.target.value })}
                  rows={12}
                  placeholder="TERMOS E CONDIÇÕES DE PRESTAÇÃO DE SERVIÇO..."
                  className="font-mono text-xs leading-relaxed"
                />
                <Button type="submit" className="min-h-11 gradient-primary shadow-medium" disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Salvar Termos
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

          </TabsContent>
          <TabsContent value="comissao" forceMount className="mt-0 data-[state=inactive]:hidden">
        <CommissionConfigCard />
          </TabsContent>
          <TabsContent value="fiscal" forceMount className="mt-0 data-[state=inactive]:hidden">
        <NfeConfigCard />
          </TabsContent>
          <TabsContent value="pagamentos" forceMount className="mt-0 data-[state=inactive]:hidden">
        <div className="max-w-2xl">
          <IntegracoesFinanceiras />
        </div>
          </TabsContent>
          <TabsContent value="copiloto" forceMount className="mt-0 data-[state=inactive]:hidden">
        <AiAgentConfigCard />
          </TabsContent>
        </Tabs>
      </div>
    </MainLayout>
  );
}
