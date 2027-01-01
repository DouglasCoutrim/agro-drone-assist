import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/ux-feedback';
import {
  PORTAL_NACIONAL_NFSE_URL,
  camposNfseAssistida,
  textoNfseAssistida,
  validarRegistroNfse,
  type NfseAssistidaCliente,
  type NfseAssistidaItem,
  type NfseAssistidaOs,
} from '@/lib/nfse-assistida';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  os: (NfseAssistidaOs & { id: string; cliente_id: string; nfse_numero?: string | null; nfse_chave?: string | null }) | null;
  onSaved?: () => void;
}

/**
 * Fluxo assistido de NFS-e do Plano MEI: dados organizados para copiar,
 * Portal Nacional oficial em nova aba e registro do número/chave depois.
 * Sem iframe, sem login gov.br dentro do LivreOS e sem promessa de emissão
 * integrada — quem emite é o usuário, no site do governo.
 */
export function NfseAssistidaDialog({ open, onOpenChange, os, onSaved }: Props) {
  const [cliente, setCliente] = useState<NfseAssistidaCliente | null>(null);
  const [itens, setItens] = useState<NfseAssistidaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [numero, setNumero] = useState('');
  const [chave, setChave] = useState('');
  const [erroRegistro, setErroRegistro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !os) return;
    setNumero(os.nfse_numero ?? '');
    setChave(os.nfse_chave ?? '');
    setErroRegistro(null);
    setLoadError(null);
    setLoading(true);
    let cancelled = false;
    (async () => {
      const [clienteRes, itensRes] = await Promise.all([
        supabase
          .from('clientes')
          .select('nome, cpf_cnpj, email, telefone, endereco, numero, complemento, bairro, cidade, estado, cep')
          .eq('id', os.cliente_id)
          .maybeSingle(),
        supabase
          .from('itens_os')
          .select('tipo, descricao, quantidade, valor_total')
          .eq('ordem_servico_id', os.id),
      ]);
      if (cancelled) return;
      if (clienteRes.error || itensRes.error) {
        setLoadError('Não foi possível carregar os dados da OS. Feche e tente novamente.');
      } else {
        setCliente((clienteRes.data as NfseAssistidaCliente | null) ?? null);
        setItens((itensRes.data as NfseAssistidaItem[] | null) ?? []);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, os]);

  if (!os) return null;
  const campos = camposNfseAssistida(os, cliente, itens);

  const copiar = async (rotulo: string, valor: string) => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(rotulo);
      toast.success('Copiado');
      window.setTimeout(() => setCopiado(null), 2000);
    } catch {
      toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  };

  const salvar = async () => {
    const erro = validarRegistroNfse(numero, chave);
    setErroRegistro(erro);
    if (erro) return;
    setSalvando(true);
    const { error } = await (supabase.from('ordens_servico') as any)
      .update({
        nfse_numero: numero.trim() || null,
        nfse_chave: chave.replace(/\s+/g, '') || null,
        nfe_emitida: true,
      })
      .eq('id', os.id);
    setSalvando(false);
    if (error) {
      toast.error('Não foi possível registrar a nota nesta OS. Tente novamente.');
      return;
    }
    toast.success('NFS-e registrada nesta OS');
    onSaved?.();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            NFS-e pelo Portal Nacional
          </DialogTitle>
          <DialogDescription>
            O LivreOS organiza os dados desta OS para você emitir a nota no site oficial do
            governo. A emissão não acontece dentro do LivreOS e nenhum login gov.br é pedido aqui.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando dados da OS...
          </div>
        ) : loadError ? (
          <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">{loadError}</p>
        ) : (
          <div className="space-y-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Copie os dados abaixo.</li>
              <li>Abra o Portal Nacional em nova aba e emita a NFS-e por lá.</li>
              <li>Volte aqui e registre o número ou a chave da nota.</li>
            </ol>

            <div className="space-y-2">
              {campos.map((campo) => (
                <div
                  key={campo.rotulo}
                  className="flex items-start justify-between gap-3 rounded-lg border bg-muted/30 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {campo.rotulo}
                    </p>
                    <p className="break-words text-sm">{campo.valor}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 shrink-0"
                    onClick={() => copiar(campo.rotulo, campo.valor)}
                    aria-label={`Copiar ${campo.rotulo}`}
                  >
                    {copiado === campo.rotulo ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
              ))}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => copiar('tudo', textoNfseAssistida(os, cliente, itens))}
              >
                <Copy className="mr-2 h-4 w-4" /> Copiar tudo
              </Button>
              <Button asChild className="min-h-11">
                <a href={PORTAL_NACIONAL_NFSE_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" /> Abrir Portal Nacional
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Endereço oficial: nfse.gov.br/EmissorNacional — confira a barra de endereços antes de
              entrar com sua conta gov.br ou certificado.
            </p>

            <div className="space-y-3 rounded-xl border p-3">
              <p className="text-sm font-semibold">Depois de emitir, registre aqui</p>
              <div className="space-y-1.5">
                <Label htmlFor="nfse-numero">Número da NFS-e</Label>
                <Input
                  id="nfse-numero"
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  placeholder="Ex.: 123"
                  inputMode="numeric"
                  aria-invalid={Boolean(erroRegistro)}
                  aria-describedby={erroRegistro ? 'nfse-registro-erro' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nfse-chave">Chave da NFS-e</Label>
                <Input
                  id="nfse-chave"
                  value={chave}
                  onChange={(e) => setChave(e.target.value)}
                  placeholder="Cole a chave completa da nota"
                  aria-invalid={Boolean(erroRegistro)}
                  aria-describedby={erroRegistro ? 'nfse-registro-erro' : undefined}
                />
              </div>
              <FieldError id="nfse-registro-erro" error={erroRegistro ?? undefined} />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button type="button" className="min-h-11" disabled={loading || salvando} onClick={salvar}>
            {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Registrar nota na OS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
