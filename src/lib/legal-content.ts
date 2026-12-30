/**
 * Textos públicos de confiança do LivreOS (privacidade, termos, reembolso,
 * cookies, descadastro e exclusão de dados).
 *
 * Regras deste arquivo:
 * - Nada de dado jurídico inventado: razão social, CNPJ, porte, abertura e
 *   endereço foram fornecidos por Douglas em 2026-12-29. O endereço público é
 *   somente “Cristalina-GO”, sem rua, número, bairro ou CEP.
 * - Nada de promessa que o sistema não cumpre hoje: descadastro e exclusão
 *   são pedidos pelo suporte, porque ainda não existe fluxo automático.
 * - Preço não mora aqui: a fonte é `plan-catalog.ts` + `subscription_plans`.
 */

export interface LegalSection {
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalDocument {
  slug: LegalSlug;
  path: string;
  title: string;
  summary: string;
  sections: LegalSection[];
}

export type LegalSlug =
  | 'privacidade'
  | 'termos'
  | 'reembolso'
  | 'cookies'
  | 'descadastro'
  | 'excluir-dados';

/**
 * Dados jurídicos da empresa responsável, fornecidos por Douglas em
 * 2026-12-29. O endereço público é exatamente “Cristalina-GO”: não acrescentar
 * rua, número, bairro ou CEP.
 */
export const EMPRESA_DADOS_PENDENTES = {
  razaoSocial: '69.506.589 Douglas Coutrim Silva' as string | null,
  cnpj: '69.506.589/0001-09' as string | null,
  porte: 'Microempreendedor Individual (MEI)' as string | null,
  abertura: '07/10/2026' as string | null,
  endereco: 'Cristalina-GO' as string | null,
} as const;

export const LEGAL_ATUALIZADO_EM = '29 de dezembro de 2026';

const PRIVACIDADE: LegalDocument = {
  slug: 'privacidade',
  path: '/privacidade',
  title: 'Política de privacidade',
  summary:
    'Quais dados o LivreOS coleta, para que usa, com quem compartilha e como você pede acesso, correção ou exclusão.',
  sections: [
    {
      title: 'Quem trata os seus dados',
      paragraphs: [
        'O LivreOS é um sistema de gestão para empresas (vendas, estoque, clientes, financeiro e ordens de serviço). Os dados da sua empresa e da sua equipe são tratados para operar o sistema que você contratou.',
        'A razão social, o CNPJ, o porte, a data de abertura e o endereço da empresa responsável estão indicados na seção “Dados da empresa” desta página. O canal oficial de contato é o suporte dentro do sistema e os contatos publicados no rodapé do site.',
      ],
    },
    {
      title: 'Quais dados coletamos',
      paragraphs: ['Coletamos só o necessário para criar a conta, operar o sistema e cobrar a assinatura:'],
      bullets: [
        'Cadastro da empresa: nome, CPF ou CNPJ, responsável, e-mail, celular/WhatsApp, telefone fixo (opcional) e endereço.',
        'Acesso: e-mail e senha (a senha fica guardada de forma protegida pelo provedor de autenticação; ninguém da equipe vê a sua senha).',
        'Uso do sistema: os registros que a sua empresa lança (clientes, produtos, vendas, ordens de serviço, financeiro, notas e anexos). Esses dados são da sua empresa.',
        'Pagamento da assinatura: dados de quem paga (nome ou razão social, CPF ou CNPJ, e-mail e telefone opcional), enviados ao provedor de pagamento para emitir a cobrança. Não guardamos número de cartão.',
        'Comunicação de marketing: só se você marcar a opção no cadastro. Ela vem desmarcada e pode ser cancelada a qualquer momento (veja a página de descadastro).',
      ],
    },
    {
      title: 'Para que usamos',
      paragraphs: [],
      bullets: [
        'Criar e manter a conta da empresa e o acesso da equipe, com permissões por perfil.',
        'Operar os módulos contratados e gerar relatórios e exportações que você pede.',
        'Emitir cobranças da assinatura e, quando contratado, documentos fiscais.',
        'Responder chamados de suporte e avisos operacionais (vencimento, bloqueio, segurança).',
        'Enviar novidades e ofertas somente para quem autorizou no cadastro.',
      ],
    },
    {
      title: 'Ferramentas de terceiros',
      paragraphs: [
        'Para funcionar, o LivreOS usa serviços de terceiros. Cada um recebe apenas os dados necessários para a sua função:',
      ],
      bullets: [
        'Supabase: banco de dados, autenticação e arquivos (fotos anexadas às ordens de serviço ficam em área privada, separada por empresa).',
        'Asaas: cobrança da assinatura e, quando a sua empresa usa, cobranças aos seus clientes (PIX, boleto e cartão).',
        'Focus NFe: emissão e recebimento de notas fiscais, somente para empresas que contratam o módulo fiscal.',
        'ViaCEP: consulta do endereço a partir do CEP digitado no cadastro.',
        'Google Fonts: carregamento das fontes da interface.',
        'OpenRouter: somente se a sua empresa ativar o Copiloto com a própria chave. Nesse caso, a mensagem enviada ao Copiloto, as últimas mensagens da conversa e o contexto da tela (rota e registro aberto) vão ao modelo Nemotron para interpretar o pedido; sem ativação, nada é enviado.',
        'Mercado Pago: somente se a sua empresa configurar essa integração para cobrar os próprios clientes.',
      ],
    },
    {
      title: 'Cookies e armazenamento no navegador',
      paragraphs: [
        'Usamos apenas armazenamento essencial: manter você conectado, lembrar preferências da interface (tema, menu, aba aberta) e rascunhos locais. Não usamos cookie de publicidade nem de rastreamento de terceiros no site. O detalhe está na página de cookies.',
      ],
    },
    {
      title: 'Compartilhamento e venda de dados',
      paragraphs: [
        'Não vendemos dados pessoais. Não compartilhamos os dados da sua empresa com outras empresas clientes: cada empresa enxerga somente os próprios registros, e o painel administrativo da plataforma não acessa as telas operacionais dos clientes.',
        'Dados só são compartilhados com os terceiros listados acima, para operar o serviço, ou quando uma obrigação legal exigir.',
      ],
    },
    {
      title: 'Por quanto tempo guardamos',
      paragraphs: [
        'Enquanto a conta estiver ativa, os registros ficam disponíveis para a sua empresa. Depois do cancelamento, o acesso é suspenso ao fim do período pago; os dados não são apagados automaticamente nesse momento, para permitir reativação e o cumprimento de obrigações fiscais e legais. Você pode pedir a exclusão a qualquer momento (veja a página de exclusão de dados).',
      ],
    },
    {
      title: 'Seus direitos',
      paragraphs: [
        'Você pode pedir acesso, correção, exportação e exclusão dos dados, além de cancelar o recebimento de marketing. Relatórios do sistema já podem ser exportados em CSV e PDF pelas telas do próprio LivreOS. Para os demais pedidos, fale com o suporte dentro do sistema ou pelos contatos do rodapé do site; confirmamos a identidade do solicitante antes de alterar ou apagar qualquer dado.',
      ],
    },
    {
      title: 'Segurança',
      paragraphs: [
        'O acesso exige login, as permissões são por perfil e por módulo, e as alterações relevantes ficam registradas em histórico de auditoria. Nenhum sistema é 100% imune: se identificarmos um incidente que afete os seus dados, avisaremos pelos canais de contato cadastrados.',
      ],
    },
    {
      title: 'Mudanças nesta política',
      paragraphs: [
        `Esta página vale a partir de ${LEGAL_ATUALIZADO_EM}. Se algo relevante mudar, atualizaremos o texto e a data aqui; mudanças que ampliem o uso dos dados só valem depois dessa publicação.`,
      ],
    },
  ],
};

const TERMOS: LegalDocument = {
  slug: 'termos',
  path: '/termos',
  title: 'Termos de uso',
  summary: 'As regras de uso do LivreOS: teste, planos, limites, cancelamento e responsabilidades.',
  sections: [
    {
      title: 'O que é o LivreOS',
      paragraphs: [
        'O LivreOS é um sistema de gestão online para empresas, acessado pelo navegador, sem instalação. Ele reúne vendas, estoque, clientes, financeiro e ordens de serviço, com módulos contratados separadamente quando indicados (por exemplo, o módulo de notas fiscais).',
      ],
    },
    {
      title: 'Teste gratuito',
      paragraphs: [
        'O cadastro começa com 7 dias de teste, sem cartão de crédito. Ao fim do teste, você escolhe um plano para continuar; se não continuar, a empresa não é cobrada e o acesso é suspenso.',
      ],
    },
    {
      title: 'Planos, limites e preço',
      paragraphs: [
        'Cada plano mostra na página de planos o preço, o número de pessoas e o limite mensal de ordens de serviço, além do que não está incluído. O valor do ciclo escolhido (mensal, semestral ou anual) e os descontos aparecem antes do pagamento, e o total da cobrança é o valor mostrado na tela de pagamento — sem taxa escondida do LivreOS.',
        'O módulo de notas fiscais é contratado separadamente, pelo valor indicado na página de planos, e não é cobrado nem ativado automaticamente pelo cadastro.',
      ],
    },
    {
      title: 'Pagamento e renovação',
      paragraphs: [
        'A assinatura é recorrente no ciclo escolhido, paga por PIX, boleto ou cartão na página do provedor de pagamento. As próximas cobranças são geradas automaticamente; você pode cancelar a qualquer momento na tela Assinatura, dentro do sistema.',
      ],
    },
    {
      title: 'Cancelamento',
      paragraphs: [
        'Cancelar não gera multa. O acesso continua até o fim do período já pago e depois a conta é suspensa; a empresa pode ser reativada quando você quiser. As regras de reembolso estão na página própria.',
      ],
    },
    {
      title: 'Sua conta e sua equipe',
      paragraphs: [
        'Você é responsável pelos acessos que cria para a equipe e pelas permissões de cada perfil. Não compartilhe senhas: cada pessoa deve ter o próprio login, para o histórico de alterações identificar quem fez o quê.',
        'Os dados lançados pela sua empresa continuam sendo da sua empresa. Você pode exportar relatórios em CSV e PDF e pedir a exclusão dos dados conforme a política de privacidade.',
      ],
    },
    {
      title: 'Uso aceitável',
      paragraphs: [],
      bullets: [
        'Não usar o sistema para atividade ilegal, fraude ou envio de spam.',
        'Não tentar acessar dados de outra empresa nem burlar limites de plano ou permissões.',
        'Não sobrecarregar a plataforma com automações abusivas fora dos recursos oferecidos.',
      ],
    },
    {
      title: 'Disponibilidade e suporte',
      paragraphs: [
        'Trabalhamos para manter o sistema disponível e corrigir falhas, mas não prometemos disponibilidade ininterrupta nem suporte 24 horas. O suporte é pelo menu Suporte, dentro do sistema, onde o chamado fica registrado e acompanhável.',
        'Recursos descritos como “contratado separadamente” ou “quando liberado” não fazem parte do plano até a contratação ou liberação.',
      ],
    },
    {
      title: 'Mudanças nos termos e nos preços',
      paragraphs: [
        `Estes termos valem a partir de ${LEGAL_ATUALIZADO_EM}. Mudanças de preço valem para ciclos futuros e são comunicadas antes da cobrança; quem já pagou um ciclo mantém o valor daquele período.`,
      ],
    },
  ],
};

const REEMBOLSO: LegalDocument = {
  slug: 'reembolso',
  path: '/reembolso',
  title: 'Regras de reembolso',
  summary: 'Teste sem cartão, cancelamento sem multa e como pedir reembolso quando ele é devido.',
  sections: [
    {
      title: 'Teste de 7 dias sem cartão',
      paragraphs: [
        'Você testa o plano escolhido por 7 dias sem cadastrar cartão. Se não continuar, nada é cobrado — não existe cobrança surpresa ao fim do teste.',
      ],
    },
    {
      title: 'Arrependimento da contratação online',
      paragraphs: [
        'Se você contratou pela internet e se arrepender em até 7 dias corridos da contratação, pode pedir o cancelamento com reembolso integral do valor pago, conforme o direito de arrependimento previsto no Código de Defesa do Consumidor. O pedido é feito pelo suporte dentro do sistema ou pelos contatos do rodapé do site.',
      ],
    },
    {
      title: 'Cancelamento depois desse prazo',
      paragraphs: [
        'Você pode cancelar quando quiser, sem multa, na tela Assinatura. Nesse caso o acesso continua até o fim do período já pago e não há reembolso proporcional do período em curso, porque o serviço permanece disponível até o vencimento.',
      ],
    },
    {
      title: 'Cobrança indevida ou duplicada',
      paragraphs: [
        'Se uma cobrança sair errada, duplicada ou depois de um cancelamento já confirmado, fale com o suporte com o comprovante: conferimos a fatura e, confirmada a cobrança indevida, devolvemos o valor pela mesma forma de pagamento, sempre que o provedor permitir.',
      ],
    },
    {
      title: 'Como o reembolso é feito',
      paragraphs: [
        'O reembolso é processado pelo provedor de pagamento (Asaas) para a mesma forma usada na compra. O prazo de crédito depende do meio de pagamento e do banco de quem pagou; o suporte informa o comprovante do estorno assim que ele é emitido. Não prometemos prazo que depende de terceiros.',
      ],
    },
    {
      title: 'Módulo de notas fiscais',
      paragraphs: [
        'O módulo de notas fiscais é contratado separadamente com o suporte. As mesmas regras valem: arrependimento em até 7 dias da contratação do módulo, e cancelamento sem multa com uso até o fim do período pago.',
      ],
    },
  ],
};

const COOKIES: LegalDocument = {
  slug: 'cookies',
  path: '/cookies',
  title: 'Política de cookies',
  summary: 'Usamos só armazenamento essencial. Sem cookie de publicidade e sem rastreamento de terceiros.',
  sections: [
    {
      title: 'O que usamos',
      paragraphs: [
        'O LivreOS não usa cookies de publicidade, de redes sociais ou de rastreamento de terceiros. Por isso não exibimos banner de consentimento: não há cookie não essencial para aceitar ou recusar.',
        'O que existe é armazenamento essencial no seu navegador, necessário para o sistema funcionar:',
      ],
      bullets: [
        'Sessão de login, para manter você conectado com segurança.',
        'Preferências da interface, como tema, grupos do menu abertos e aba ativa.',
        'Rascunhos locais de formulários e estado temporário de telas, para você não perder o que digitou.',
        'Cache do aplicativo instalável (PWA), para abrir mais rápido e funcionar como atalho na tela inicial.',
      ],
    },
    {
      title: 'Medição de uso',
      paragraphs: [
        'O código do site está preparado para medir eventos básicos (visita à página, início de cadastro e de pagamento), mas nenhum script de medição de terceiros (Google Analytics, Meta Pixel ou similar) está carregado hoje. Se isso mudar, esta página será atualizada antes e, havendo cookie não essencial, passaremos a pedir o seu consentimento.',
      ],
    },
    {
      title: 'Como limpar',
      paragraphs: [
        'Você pode apagar o armazenamento do site nas configurações do navegador a qualquer momento. Ao fazer isso, será desconectado e as preferências locais serão reiniciadas; os dados da sua empresa no servidor não são afetados.',
      ],
    },
  ],
};

const DESCADASTRO: LegalDocument = {
  slug: 'descadastro',
  path: '/descadastro',
  title: 'Descadastro de comunicações',
  summary: 'Como parar de receber novidades e ofertas do LivreOS, sem perder avisos operacionais da conta.',
  sections: [
    {
      title: 'Marketing só com a sua autorização',
      paragraphs: [
        'Novidades, dicas e ofertas por e-mail, SMS ou WhatsApp só são enviadas para quem marcou essa opção no cadastro — ela vem desmarcada. Se você nunca autorizou, não deve receber esse tipo de mensagem.',
      ],
    },
    {
      title: 'Como cancelar',
      paragraphs: [
        'Peça o descadastro pelo suporte dentro do sistema ou pelos contatos publicados no rodapé do site, informando o e-mail ou telefone que recebe as mensagens. Registramos o cancelamento e paramos os envios de marketing para esse contato. Ainda não existe um botão automático de descadastro; o pedido é atendido pela equipe e confirmado na resposta.',
      ],
    },
    {
      title: 'O que continua chegando',
      paragraphs: [
        'Avisos operacionais da conta (vencimento da assinatura, bloqueio, segurança e respostas de suporte) continuam sendo enviados enquanto a conta existir, porque são necessários para operar o serviço. Eles não são marketing.',
      ],
    },
  ],
};

const EXCLUIR_DADOS: LegalDocument = {
  slug: 'excluir-dados',
  path: '/excluir-dados',
  title: 'Excluir os dados',
  summary: 'Como pedir a exclusão dos dados da empresa e o que acontece depois do pedido.',
  sections: [
    {
      title: 'Antes de excluir, exporte',
      paragraphs: [
        'Os relatórios do sistema podem ser exportados em CSV e PDF pelas telas do LivreOS. Recomendamos exportar o que a sua empresa precisa guardar (por obrigação fiscal ou contábil) antes de pedir a exclusão, porque depois dela não há como recuperar os registros.',
      ],
    },
    {
      title: 'Como pedir',
      paragraphs: [
        'O pedido é feito pelo suporte dentro do sistema ou pelos contatos do rodapé do site, pelo administrador da conta. Confirmamos a identidade do solicitante e quais dados devem ser excluídos antes de apagar qualquer coisa. Ainda não existe um botão automático de exclusão total; o processo é atendido e confirmado pela equipe, sem prometer um prazo que não controlamos — você recebe a confirmação quando a exclusão for concluída.',
      ],
    },
    {
      title: 'O que pode ser mantido',
      paragraphs: [
        'Registros que a lei obriga a guardar (por exemplo, documentos fiscais e comprovantes de pagamento da assinatura) podem ser mantidos pelo prazo legal, mesmo após a exclusão dos demais dados. Nesse caso, informamos o que foi mantido e por quê.',
      ],
    },
    {
      title: 'Cancelar não é excluir',
      paragraphs: [
        'Cancelar a assinatura suspende o acesso ao fim do período pago, mas não apaga os dados automaticamente — isso permite reativar a conta depois. Se a sua intenção é apagar, faça também o pedido de exclusão.',
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS: LegalDocument[] = [
  PRIVACIDADE,
  TERMOS,
  REEMBOLSO,
  COOKIES,
  DESCADASTRO,
  EXCLUIR_DADOS,
];

export function legalDocument(slug: LegalSlug): LegalDocument {
  const doc = LEGAL_DOCUMENTS.find((item) => item.slug === slug);
  if (!doc) throw new Error(`Documento legal desconhecido: ${slug}`);
  return doc;
}

/** Links do rodapé público, sempre presentes (não dependem do painel). */
export const LEGAL_LINKS: { label: string; path: string }[] = LEGAL_DOCUMENTS.map((doc) => ({
  label: doc.title,
  path: doc.path,
}));
