import { useState, useEffect } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Building2, Save, Loader2, FileText, Pencil, X, Upload, Image, Trash2 } from "lucide-react";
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
  const { config, loading: configLoading, refetch } = useEmpresaConfig();
  const { organization } = useOrganization();
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [aba, setAba] = useTabParam(["dados","termos","comissao","fiscal","pagamentos","copiloto"], "dados");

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

  useEffect(() => {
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
    if (!organization?.id) {
      toast.error("Empresa não identificada.");
      return;
    }
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Usuário não autenticado.");

      const validacao = validarConfigOperacional(form);
      if (validacao.ok === false) {
        toast.error(validacao.erro);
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
    setIsEditing(false);
  };

  if (configLoading) {
    return (
      <MainLayout>
        <PageSkeleton label="Carregando empresa e fiscal" />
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
            <TabsTrigger value="dados">Dados da empresa</TabsTrigger>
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
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Nome da Empresa *</Label>
                    <Input
                      value={form.nome_empresa}
                      onChange={(e) => setForm({ ...form, nome_empresa: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Responsável</Label>
                    <Input
                      value={form.responsavel}
                      onChange={(e) => setForm({ ...form, responsavel: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>CPF/CNPJ</Label>
                    <Input
                      value={form.cnpj}
                      onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                      placeholder="00.000.000/0000-00"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Telefone</Label>
                    <Input
                      value={form.telefone}
                      onChange={(e) => setForm({ ...form, telefone: e.target.value })}
                    />
                  </div>
                  <div className="col-span-full space-y-2">
                    <Label>Endereço</Label>
                    <Input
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
                      <Label>Taxa de Bancada</Label>
                      <HelpTooltip content="Valor cobrado para cobrir custos de diagnóstico caso o orçamento seja reprovado pelo cliente." />
                    </div>
                    <Input
                      value={form.taxa_bancada}
                      onChange={(e) => setForm({ ...form, taxa_bancada: e.target.value })}
                      placeholder="R$ 0,00"
                      inputMode="decimal"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Label>Prazo de Diagnóstico</Label>
                      <HelpTooltip content="Tempo médio (em dias úteis) que sua oficina leva para emitir o diagnóstico após o recebimento do equipamento." />
                    </div>
                    <Input
                      value={form.prazo_diagnostico}
                      onChange={(e) => setForm({ ...form, prazo_diagnostico: e.target.value })}
                      placeholder="Ex: 3 dias úteis"
                    />
                  </div>
                  <div className="col-span-full space-y-2">
                    <div className="flex items-center gap-2">
                      <Label>Garantia</Label>
                      <HelpTooltip content="Período padrão de garantia oferecido sobre os serviços executados (não cobre mau uso, quedas ou umidade)." />
                    </div>
                    <Input
                      value={form.garantia}
                      onChange={(e) => setForm({ ...form, garantia: e.target.value })}
                      placeholder="Ex: 90 dias sobre o serviço executado"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button className="gradient-primary shadow-medium" onClick={handleSave} disabled={saving}>
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Salvar Configurações
                  </Button>
                  <Button variant="outline" onClick={handleCancel} disabled={saving}>
                    <X className="mr-2 h-4 w-4" />
                    Cancelar
                  </Button>
                </div>
              </>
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
              <>
                <Textarea
                  value={form.termos_servico}
                  onChange={(e) => setForm({ ...form, termos_servico: e.target.value })}
                  rows={12}
                  placeholder="TERMOS E CONDIÇÕES DE PRESTAÇÃO DE SERVIÇO..."
                  className="font-mono text-xs leading-relaxed"
                />
                <Button className="gradient-primary shadow-medium" onClick={handleSave} disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Salvar Termos
                </Button>
              </>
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
