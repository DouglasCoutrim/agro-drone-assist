import {
  LayoutDashboard, FileText, BarChart3, DollarSign, Settings, Users, CreditCard, UsersRound,
  Building2, ClipboardList, LifeBuoy, BookOpen, Bell, Wrench, Monitor, Calculator, ShoppingCart, Package, Truck,
  History, BadgeDollarSign, CalendarClock, TrendingUp, Bot, Home, Share2,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string; icon: LucideIcon; href: string; roles: string[];
  feature?: "copilot";
  /** Recurso do plano exigido para o item aparecer (gate da matriz comercial). */
  planFeature?: string;
}
export interface NavSection { title: string; items: NavItem[] }
export interface NavFeatures {
  copilot?: boolean;
  /** Recursos efetivos do plano; undefined = ainda carregando (não esconde). */
  planFeatures?: readonly string[];
}

const ALL = ["admin", "tecnico", "consulta"];
const STAFF = ["admin", "tecnico"];
const ADMIN = ["admin"];

/**
 * Fonte única do menu híbrido escolhido por Douglas em 2027-01-01:
 * celular por tarefa (Modelo B) e computador por assunto com favoritos e
 * recentes (Modelo C). As oito áreas abaixo são os assuntos do computador e
 * também a fonte da árvore de permissões; os grupos de tarefa do celular
 * apenas reagrupam os mesmos itens, sem rota, papel ou plano novos.
 * Cada assunto mora num lugar só: nota fiscal fica em Notas Fiscais, dinheiro
 * em Financeiro e material, fornecedor e ferramenta em Estoque.
 *
 * Este arquivo define apenas o que aparece no menu. As rotas continuam todas em
 * `src/App.tsx` e seguem acessíveis pela barra de endereços mesmo quando o item não
 * está aqui — é o caso de `/vendas?nova=1&nfe=1` (item "Nova NF-e", retirado do menu)
 * e de `/technician/financeiro` (item "Meu Financeiro", que passou a ser alcançado
 * pelo botão dentro do painel do técnico).
 */
export const navSections: NavSection[] = [
  {
    title: "Início",
    items: [
      { title: "Dashboard", icon: LayoutDashboard, href: "/dashboard", roles: ALL },
      { title: "Meu Painel (Técnico)", icon: Wrench, href: "/technician/dashboard", roles: STAFF },
      { title: "Oficina ao Vivo (TV)", icon: Monitor, href: "/workshop/live", roles: ALL },
    ],
  },
  {
    title: "Oficina",
    items: [
      { title: "Ordens de Serviço", icon: FileText, href: "/ordens-servico", roles: ALL },
      { title: "Orçamentos", icon: ClipboardList, href: "/orcamentos", roles: STAFF },
      { title: "Clientes", icon: Users, href: "/clientes", roles: ALL },
      { title: "Serviços", icon: Wrench, href: "/servicos", roles: ALL },
    ],
  },
  {
    title: "Vendas",
    items: [
      { title: "Nova Venda (PDV)", icon: Calculator, href: "/pdv", roles: STAFF, planFeature: "vendas" },
      { title: "Pedidos de Venda", icon: ShoppingCart, href: "/vendas", roles: STAFF, planFeature: "vendas" },
    ],
  },
  {
    title: "Notas Fiscais",
    items: [
      { title: "Notas Fiscais", icon: FileText, href: "/fiscal/notas", roles: STAFF },
      { title: "NF-e de venda", icon: FileText, href: "/fiscal/nfe/venda", roles: STAFF, planFeature: "fiscal_nfe" },
      { title: "Nova NFS-e (serviço)", icon: FileText, href: "/fiscal/nfse", roles: STAFF, planFeature: "fiscal_nfse" },
      { title: "Importar XML (NF-e)", icon: FileText, href: "/estoque/importar-xml", roles: STAFF, planFeature: "fiscal_recepcao" },
      { title: "Devolução de venda", icon: FileText, href: "/fiscal/nfe/devolucao-venda", roles: ADMIN, planFeature: "fiscal_nfe" },
      { title: "Devolução de compra", icon: FileText, href: "/fiscal/nfe/devolucao-compra", roles: ADMIN, planFeature: "fiscal_nfe" },
    ],
  },
  {
    title: "Estoque",
    items: [
      { title: "Produtos e Peças", icon: Package, href: "/estoque", roles: ALL, planFeature: "estoque" },
      { title: "Meu Estoque (técnico)", icon: Package, href: "/meu-estoque", roles: STAFF, planFeature: "estoque" },
      { title: "Pedidos de Compra", icon: ShoppingCart, href: "/compras", roles: STAFF, planFeature: "estoque" },
      { title: "Fornecedores", icon: Building2, href: "/fornecedores", roles: ALL, planFeature: "estoque" },
      { title: "Transportadoras", icon: Truck, href: "/transportadoras", roles: ALL, planFeature: "estoque" },
      { title: "Ferramentas e Equipamentos", icon: Wrench, href: "/patrimonio", roles: ADMIN, planFeature: "estoque" },
      { title: "Itens para Demonstração", icon: Package, href: "/demonstracoes", roles: STAFF, planFeature: "estoque" },
    ],
  },
  {
    title: "Financeiro",
    items: [
      { title: "Financeiro", icon: DollarSign, href: "/financeiro", roles: STAFF },
      { title: "Contas a Receber", icon: TrendingUp, href: "/contas-receber", roles: STAFF, planFeature: "contas_receber" },
      { title: "Contas a Pagar", icon: CalendarClock, href: "/contas-pagar", roles: STAFF, planFeature: "contas_pagar" },
      { title: "Cobranças", icon: CreditCard, href: "/cobrancas", roles: STAFF, planFeature: "cobrancas_asaas" },
      { title: "Comissões", icon: BadgeDollarSign, href: "/comissoes", roles: ADMIN, planFeature: "financeiro" },
      { title: "Relatórios", icon: BarChart3, href: "/relatorios", roles: ALL },
    ],
  },
  {
    title: "Configurações",
    items: [
      { title: "Empresa e fiscal", icon: Building2, href: "/empresa", roles: ADMIN },
      { title: "Configurações gerais", icon: Settings, href: "/configuracoes", roles: ADMIN },
      { title: "Equipe", icon: UsersRound, href: "/equipe", roles: ADMIN },
      { title: "Checklist de OS", icon: ClipboardList, href: "/admin/configuracao-os", roles: ADMIN, planFeature: "checklists" },
      { title: "Auditoria", icon: History, href: "/auditoria", roles: ADMIN },
      { title: "Assinatura", icon: CreditCard, href: "/assinatura", roles: ADMIN },
    ],
  },
  {
    title: "Ajuda",
    items: [
      { title: "LivreOS Copiloto", icon: Bot, href: "/copiloto", roles: ALL, feature: "copilot" },
      { title: "Central de Ajuda", icon: BookOpen, href: "/wiki", roles: ALL },
      { title: "Suporte", icon: LifeBuoy, href: "/suporte", roles: ALL },
      { title: "Indicar o LivreOS", icon: Share2, href: "/indicar", roles: ALL },
      { title: "Notificações", icon: Bell, href: "/notificacoes", roles: ALL },
    ],
  },
];

/**
 * Páginas que continuam valendo para permissão mesmo sem item no menu.
 *
 * "Meu Financeiro" saiu do menu (o técnico chega pelo botão dentro do painel), mas o
 * bloqueio por usuário precisa continuar existindo: a tela segue aparecendo na árvore de
 * permissões da Equipe e continua sendo verificada pelo ProtectedRoute. Estes itens NÃO
 * são renderizados no menu lateral nem na barra inferior.
 */
export const extraPermissionItems: NavItem[] = [
  { title: "Meu Financeiro (técnico)", icon: Calculator, href: "/technician/financeiro", roles: ["tecnico"] },
];

/** Tudo que pode ser bloqueado: itens do menu mais os que ficaram fora dele. */
export const permissionItems: NavItem[] = [
  ...navSections.flatMap((s) => s.items),
  ...extraPermissionItems,
];

/**
 * Acesso a uma tela: admin sempre passa; os demais precisam ter um papel
 * aceito pelo item do menu E não ter o href bloqueado na árvore da Equipe
 * (`rotas_bloqueadas`). É a mesma regra do menu e do ProtectedRoute — digitar
 * a URL não abre tela que o papel não vê no menu.
 */
export function canAccessHref(href: string, roles: string[], blocked: string[]): boolean {
  if (roles.includes("admin")) return true;
  const item = permissionItems.find((i) => i.href === href);
  if (item && !roles.some((r) => item.roles.includes(r))) return false;
  return !blocked.includes(href);
}

/**
 * Finds the permission href matching the current URL (exact path+query first, then path).
 * Usa `permissionItems`, não `navSections`: uma tela que saiu do menu continua sendo
 * verificada pelo ProtectedRoute.
 */
export function matchNavHref(pathname: string, search = ""): string | null {
  const all = permissionItems.map((i) => i.href);
  const full = pathname + search;
  return all.find((h) => h === full) ?? all.find((h) => h === pathname) ?? null;
}

export function sectionsForRoles(roles: string[], blocked: string[] = [], features: NavFeatures = {}): NavSection[] {
  return navSections
    .map((s) => ({
      ...s,
      items: s.items.filter((i) =>
        roles.some((r) => i.roles.includes(r))
        && canAccessHref(i.href, roles, blocked)
        && (i.feature !== "copilot" || features.copilot === true)
        && (!i.planFeature || !features.planFeatures || features.planFeatures.includes(i.planFeature)),
      ),
    }))
    .filter((s) => s.items.length > 0);
}

/**
 * Grupos de tarefa do celular (Modelo B): Atender, Vender, Controlar e
 * Configurar. Cobrem os 39 itens do menu exatamente uma vez; o teste em
 * permissionTree.test.ts trava cobertura e duplicidade.
 */
export const taskGroups: { title: string; hrefs: string[] }[] = [
  {
    title: "Atender",
    hrefs: ["/dashboard", "/technician/dashboard", "/workshop/live", "/ordens-servico", "/orcamentos", "/clientes", "/servicos"],
  },
  {
    title: "Vender",
    hrefs: ["/pdv", "/vendas", "/fiscal/notas", "/fiscal/nfe/venda", "/fiscal/nfse", "/estoque/importar-xml", "/fiscal/nfe/devolucao-venda", "/fiscal/nfe/devolucao-compra"],
  },
  {
    title: "Controlar",
    hrefs: ["/estoque", "/meu-estoque", "/compras", "/fornecedores", "/transportadoras", "/patrimonio", "/demonstracoes", "/financeiro", "/contas-receber", "/contas-pagar", "/cobrancas", "/comissoes", "/relatorios"],
  },
  {
    title: "Configurar",
    hrefs: ["/empresa", "/configuracoes", "/equipe", "/admin/configuracao-os", "/auditoria", "/assinatura", "/copiloto", "/wiki", "/suporte", "/indicar", "/notificacoes"],
  },
];

/**
 * Menu do celular por tarefa, com o mesmo filtro de papel, tela bloqueada,
 * Copiloto e plano do menu por assunto. Grupo sem item visível some.
 */
export function taskSectionsForRoles(roles: string[], blocked: string[] = [], features: NavFeatures = {}): NavSection[] {
  const visible = new Map(
    sectionsForRoles(roles, blocked, features).flatMap((s) => s.items).map((i) => [i.href, i]),
  );
  return taskGroups
    .map((group) => ({
      title: group.title,
      items: group.hrefs.flatMap((href) => {
        const item = visible.get(href);
        return item ? [item] : [];
      }),
    }))
    .filter((group) => group.items.length > 0);
}

/** Atalhos fixos do balcão, sempre visíveis no topo do menu. */
export const quickActions: NavItem[] = [
  { title: "Nova OS", icon: FileText, href: "/ordens-servico", roles: ALL },
  { title: "Nova venda", icon: Calculator, href: "/pdv", roles: STAFF, planFeature: "vendas" },
  { title: "Clientes", icon: Users, href: "/clientes", roles: ALL },
  { title: "Financeiro", icon: DollarSign, href: "/financeiro", roles: STAFF },
];

/** Atalhos que o usuário pode ver: mesmo papel, bloqueio e gate de plano do menu. */
export function quickActionsForRoles(roles: string[], blocked: string[] = [], features: NavFeatures = {}): NavItem[] {
  return quickActions.filter((i) =>
    roles.some((r) => i.roles.includes(r))
    && canAccessHref(i.href, roles, blocked)
    && (!i.planFeature || !features.planFeatures || features.planFeatures.includes(i.planFeature)),
  );
}

/** Abas principais do celular: tarefas do balcão, nesta ordem. */
export const mobileTabs: NavItem[] = [
  { title: "Início", icon: Home, href: "/dashboard", roles: ALL },
  { title: "OS", icon: ClipboardList, href: "/ordens-servico", roles: ALL },
  { title: "Vender", icon: Calculator, href: "/pdv", roles: STAFF, planFeature: "vendas" },
  { title: "Clientes", icon: Users, href: "/clientes", roles: ALL },
];

/** Abas visíveis no celular: mesmo papel, bloqueio e gate de plano do menu. */
export function mobileTabsForRoles(roles: string[], blocked: string[] = [], features: NavFeatures = {}): NavItem[] {
  return mobileTabs.filter((i) =>
    roles.some((r) => i.roles.includes(r))
    && canAccessHref(i.href, roles, blocked)
    && (!i.planFeature || !features.planFeatures || features.planFeatures.includes(i.planFeature)),
  );
}

/** Rota pertence a uma aba principal? Vendas também acende "Vender". */
export function isMobileTabActive(href: string, pathname: string): boolean {
  if (href === "/pdv") return pathname === "/pdv" || pathname.startsWith("/pdv/") || pathname === "/vendas" || pathname.startsWith("/vendas/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Item ativo para a rota aberta: o href mais longo que é a rota ou pai dela.
 * O mais longo vence para /estoque/importar-xml não destacar também /estoque.
 */
export function activeHrefForPathname(sections: NavSection[], pathname: string): string | null {
  const hrefs = sections.flatMap((s) => s.items.map((i) => i.href));
  const matches = hrefs.filter((h) => pathname === h || pathname.startsWith(`${h}/`));
  return matches.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Título do grupo que contém a rota aberta, ou null fora do menu. */
export function sectionTitleForPathname(sections: NavSection[], pathname: string): string | null {
  const active = activeHrefForPathname(sections, pathname);
  if (!active) return null;
  return sections.find((s) => s.items.some((i) => i.href === active))?.title ?? null;
}

/**
 * Acordeão de verdade: o grupo da rota atual fica sempre aberto e no máximo
 * um outro grupo, aberto manualmente pelo usuário.
 */
export function openSectionTitles(sections: NavSection[], pathname: string, manualTitle: string | null): string[] {
  const titles = new Set<string>();
  const active = sectionTitleForPathname(sections, pathname);
  if (active) titles.add(active);
  if (manualTitle && sections.some((s) => s.title === manualTitle)) titles.add(manualTitle);
  return [...titles];
}

/** Clique num grupo: o da rota atual não fecha; o manual fecha; outro troca. */
export function toggleManualSection(manualTitle: string | null, clickedTitle: string, activeTitle: string | null): string | null {
  if (clickedTitle === activeTitle) return manualTitle;
  return manualTitle === clickedTitle ? null : clickedTitle;
}
