import { formatCpfCnpj, formatPhone } from "@/lib/formatters";

/**
 * Variação percentual honesta: sem base no período anterior não existe
 * percentual (devolver 100% quando se sai do zero engana o usuário).
 */
export function variacaoPercentual(atual: number, anterior: number): number | null {
  if (!Number.isFinite(atual) || !Number.isFinite(anterior) || anterior === 0) return null;
  return ((atual - anterior) / Math.abs(anterior)) * 100;
}

/** Telefone para exibição: aplica a máscara só quando há dígitos suficientes. */
export function telefoneExibicao(valor?: string | null): string {
  const bruto = String(valor || "").trim();
  if (!bruto) return "-";
  const digitos = bruto.replace(/\D/g, "");
  return digitos.length >= 10 ? formatPhone(digitos) : bruto;
}

/** CPF/CNPJ para exibição: aplica a máscara só com 11 ou 14 dígitos. */
export function documentoExibicao(valor?: string | null): string {
  const bruto = String(valor || "").trim();
  if (!bruto) return "-";
  const digitos = bruto.replace(/\D/g, "");
  return digitos.length === 11 || digitos.length === 14 ? formatCpfCnpj(digitos) : bruto;
}

const STATUS_OS: Record<string, string> = {
  recebido: "Recebido",
  aberta: "Aberta",
  aguardando_diagnostico: "Aguardando diagnóstico",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado: "Aprovado",
  em_andamento: "Em andamento",
  em_reparo: "Em reparo",
  em_testes: "Em testes",
  aguardando_peca: "Aguardando peça",
  pronto_retirada: "Pronto para retirada",
  concluida: "Concluída",
  finalizada: "Finalizada",
  entregue: "Entregue",
  cancelada: "Cancelada",
};

/** Rótulo em português de um enum; desconhecido vira texto legível, nunca código cru. */
export function rotuloEnum(valor?: string | null, conhecidos: Record<string, string> = {}): string {
  const chave = String(valor || "").trim();
  if (!chave) return "Não informado";
  if (conhecidos[chave]) return conhecidos[chave];
  if (STATUS_OS[chave]) return STATUS_OS[chave];
  const texto = chave.replace(/[_-]+/g, " ").trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export interface NotaResumo {
  status?: string | null;
  numero?: string | number | null;
  cliente_nome?: string | null;
  cliente_cpf_cnpj?: string | null;
  chave_acesso?: string | null;
}

/** Nota que exige ação do usuário: rejeitada ou denegada. */
export function notaComErro(nota: NotaResumo): boolean {
  return ["rejeitado", "denegado"].includes(String(nota.status || "").toLowerCase());
}

export function contarNotas(notas: NotaResumo[]): { comErro: number; processando: number } {
  return {
    comErro: notas.filter(notaComErro).length,
    processando: notas.filter((n) => String(n.status || "").toLowerCase() === "processando").length,
  };
}

/** Busca de notas por número, cliente, documento ou chave, sem acento/caixa. */
export function notaCorrespondeBusca(nota: NotaResumo, busca: string): boolean {
  const termo = normalizar(busca);
  if (!termo) return true;
  const campos = [nota.numero, nota.cliente_nome, nota.cliente_cpf_cnpj, nota.chave_acesso];
  return campos.some((campo) => normalizar(String(campo || "")).includes(termo)
    || String(campo || "").replace(/\D/g, "").includes(termo.replace(/\D/g, "")) && termo.replace(/\D/g, "").length >= 3);
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
