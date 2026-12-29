# Lei de Postel — 2026-12-29

Seja conservador no que envia e liberal no que aceita.

- Fonte única: `supabase/functions/_shared/postel.ts`, usada pelo front e pelas Edge Functions.
- Entrada tolerante: telefone com +55/zero/máscara, documento e CEP com ou sem máscara,
  e-mail com caixa e espaços, valor com vírgula/ponto/milhar/R$, data ISO ou brasileira,
  booleano sim/não/1/0, enum com caixa/acento/sinônimo, cabeçalho CSV com sinônimo.
- Saída canônica: telefone DDD+número, documento e CEP só dígitos na normalização,
  e-mail minúsculo, valor numérico, data `yyyy-mm-dd`, enum do conjunto fechado.
- Segurança intacta: permissão, tenant, autenticação, dígito verificador e regra
  fiscal continuam rígidos. Valor inválido vira NaN para o chamador aplicar padrão
  seguro ou recusar; data impossível é recusada.
