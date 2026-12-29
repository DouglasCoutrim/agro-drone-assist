import { useState, useEffect } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PainelOrdenavel } from "@/components/layout/PainelOrdenavel";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Download, FileText, DollarSign, TrendingUp, TrendingDown,
  Users, Package, Zap, Loader2, Calendar, AlertTriangle
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import { FechamentoDia } from "@/components/relatorios/FechamentoDia";
import { RelatorioPersonalizado } from "@/components/relatorios/RelatorioPersonalizado";
import { usePagination } from "@/hooks/usePagination";
import { RecordPagination } from "@/components/RecordPagination";
import { todayDateInput } from "@/lib/formatters";
import { useOrganization } from "@/hooks/useOrganization";
import { inicioPeriodoRelatorio, fimExclusivoRelatorio, resumirFinanceiro, gerarCsvRelatorio, type PeriodoRelatorio } from "@/lib/relatorios";
import { rotuloEnum } from "@/lib/ux-indicadores";

const COLORS = ['hsl(var(--primary))', 'hsl(var(--success))', 'hsl(var(--warning))', 'hsl(var(--destructive))', '#8884d8', '#82ca9d'];

const EQUIPAMENTO_LABELS: Record<string, string> = {
  drone_agricola: 'Drone agrícola', drone_convencional: 'Drone de imagem', bateria: 'Bateria',
  controle: 'Controle remoto', outro: 'Outro equipamento',
};

export default function Relatorios() {
  const [loading, setLoading] = useState(true);
  const { organization } = useOrganization();
  const [periodo, setPeriodo] = useState<PeriodoRelatorio>('mes');
  const [stats, setStats] = useState({ osConcluidas: 0, faturamento: 0, despesas: 0, totalClientes: 0, totalItensEstoque: 0, osAbertas: 0 });
  const [osByStatus, setOsByStatus] = useState<{ name: string; value: number }[]>([]);
  const [osByEquip, setOsByEquip] = useState<{ name: string; value: number }[]>([]);
  const [finData, setFinData] = useState<{ name: string; receita: number; despesa: number }[]>([]);
  const [lowStock, setLowStock] = useState<{ descricao: string; quantidade: number; estoque_minimo: number }[]>([]);
  const [topClientes, setTopClientes] = useState<{ nome: string; total: number }[]>([]);
  const lowStockPagination = usePagination(lowStock);

  useEffect(() => { if (organization?.id) fetchAll(); }, [periodo, organization?.id]);

  const fetchAll = async () => {
      if (!organization?.id) return;
      setLoading(true);
      try {
        const orgId = organization.id;
        const startDate = inicioPeriodoRelatorio(periodo);
        const endDate = fimExclusivoRelatorio();
        const [osRes, finRes, clientesRes, estoqueRes] = await Promise.all([
          supabase.from('ordens_servico').select('*').eq('organization_id', orgId)
            .gte('created_at', startDate.toISOString()).lt('created_at', endDate.toISOString()),
          supabase.from('financeiro').select('*').eq('organization_id', orgId)
            .gte('data_transacao', todayDateInput(startDate)).lt('data_transacao', todayDateInput(endDate)),
          supabase.from('clientes').select('*', { count: 'exact', head: true }).eq('organization_id', orgId),
          supabase.from('itens_estoque').select('*').eq('organization_id', orgId),
        ]);
        for (const res of [osRes, finRes, clientesRes, estoqueRes]) {
          if (res.error) throw res.error;
        }

      const os = osRes.data || [];
      const fin = finRes.data || [];
      const estoque = estoqueRes.data || [];

      // Stats (estornados fora do financeiro)
      const { receitas, despesas, porCategoria } = resumirFinanceiro(fin);
      setStats({
        osConcluidas: os.filter(o => o.status === 'concluida' || o.status === 'entregue').length,
        faturamento: receitas, despesas,
        totalClientes: clientesRes.count || 0,
        totalItensEstoque: estoque.length,
        osAbertas: os.filter(o => o.status === 'aberta' || o.status === 'em_andamento').length,
      });

      // OS by status pie
      const statusCount: Record<string, number> = {};
      os.forEach(o => { statusCount[o.status] = (statusCount[o.status] || 0) + 1; });
      setOsByStatus(Object.entries(statusCount).map(([k, v]) => ({ name: rotuloEnum(k), value: v })));

      // OS by equipment type
      const equipCount: Record<string, number> = {};
      os.forEach(o => { equipCount[o.tipo_equipamento] = (equipCount[o.tipo_equipamento] || 0) + 1; });
      setOsByEquip(Object.entries(equipCount).map(([k, v]) => ({ name: rotuloEnum(k, EQUIPAMENTO_LABELS), value: v })));

      // Financial by category bar chart
      setFinData(Object.entries(porCategoria).map(([k, v]) => ({ name: rotuloEnum(k), ...v })));

      // Low stock items
      setLowStock(estoque.filter(i => i.quantidade <= i.estoque_minimo).map(i => ({
        descricao: i.descricao, quantidade: i.quantidade, estoque_minimo: i.estoque_minimo
      })));

      // Top clientes by OS count
      const clienteOsCount: Record<string, number> = {};
      os.forEach(o => { clienteOsCount[o.cliente_id] = (clienteOsCount[o.cliente_id] || 0) + 1; });
      const { data: clienteNames, error: clienteError } = await supabase.from('clientes').select('id, nome').eq('organization_id', orgId);
      if (clienteError) throw clienteError;
      const cMap = new Map((clienteNames || []).map(c => [c.id, c.nome]));
      setTopClientes(
        Object.entries(clienteOsCount)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([id, total]) => ({ nome: cMap.get(id) || 'Desconhecido', total }))
      );
    } catch (e) { console.error(e); toast.error('Erro ao carregar relatórios'); } finally { setLoading(false); }
  };

  const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

  const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));

  const periodoLabel = { semana: 'Última Semana', mes: 'Este Mês', trimestre: 'Trimestre', ano: 'Este Ano' }[periodo];
  const semDados = !osByStatus.length && !osByEquip.length && !finData.length && !lowStock.length && !topClientes.length
    && Object.values(stats).every((v) => v === 0);
  const exportarDesabilitado = loading || semDados;

  const handleExportCsv = () => {
    const csv = gerarCsvRelatorio({
      periodo: periodoLabel,
      geradoEm: new Date().toLocaleDateString('pt-BR'),
      stats, osByStatus, osByEquip, finData, lowStock, topClientes,
    });
    const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorios_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    const printContent = document.getElementById('report-content');
    if (!printContent) return;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<html><head><title>Relatórios - LivreOS</title><style>
      body{font-family:system-ui,sans-serif;padding:40px;color:#333}
      h1{font-size:24px;margin-bottom:20px}h2{font-size:18px;margin:24px 0 12px}
      .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px}
      .stat{padding:16px;border:1px solid #e5e7eb;border-radius:8px;text-align:center}
      .stat-value{font-size:24px;font-weight:700}.stat-label{font-size:12px;color:#6b7280}
      table{width:100%;border-collapse:collapse;margin:12px 0}th,td{padding:8px 12px;border:1px solid #e5e7eb;text-align:left;font-size:13px}
      th{background:#f9fafb;font-weight:600}
    </style></head><body>
      <h1>Relatórios - LivreOS</h1><p>Gerado em: ${new Date().toLocaleDateString('pt-BR')}</p>
      <div class="stats">
        <div class="stat"><div class="stat-value">${stats.osConcluidas}</div><div class="stat-label">OS Concluídas</div></div>
        <div class="stat"><div class="stat-value">${fmt(stats.faturamento)}</div><div class="stat-label">Faturamento</div></div>
        <div class="stat"><div class="stat-value">${fmt(stats.despesas)}</div><div class="stat-label">Despesas</div></div>
        <div class="stat"><div class="stat-value">${stats.totalClientes}</div><div class="stat-label">Clientes</div></div>
      </div>
      <h2>OS por Status</h2><table><tr><th>Status</th><th>Quantidade</th></tr>
        ${osByStatus.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.value)}</td></tr>`).join('')}
      </table>
      <h2>Itens com Estoque Baixo</h2><table><tr><th>Item</th><th>Qtd Atual</th><th>Mínimo</th></tr>
        ${lowStock.map(i => `<tr><td>${esc(i.descricao)}</td><td>${esc(i.quantidade)}</td><td>${esc(i.estoque_minimo)}</td></tr>`).join('')}
      </table>
      <h2>Top 5 Clientes por OS</h2><table><tr><th>Cliente</th><th>Total OS</th></tr>
        ${topClientes.map(c => `<tr><td>${esc(c.nome)}</td><td>${esc(c.total)}</td></tr>`).join('')}
      </table>
    </body></html>`);
    w.document.close();
    w.print();
  };

  return (
    <MainLayout>
      <div className="space-y-6" id="report-content">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <PageHeader
            dataTour="relatorios-page"
            title="Relatórios"
            subtitle="Análises e relatórios gerenciais com dados reais"
          />
          <div className="flex items-center gap-3">
            <Select value={periodo} onValueChange={(v) => setPeriodo(v as PeriodoRelatorio)}>
              <SelectTrigger data-tour="relatorios-periodo" className="w-40"><Calendar className="h-4 w-4 mr-2" /><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="semana">Última Semana</SelectItem>
                <SelectItem value="mes">Este Mês</SelectItem>
                <SelectItem value="trimestre">Trimestre</SelectItem>
                <SelectItem value="ano">Este Ano</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={handleExportCsv} disabled={exportarDesabilitado} title={exportarDesabilitado ? "Aguarde carregar ou escolha um período com dados" : undefined}>
              <Download className="mr-2 h-4 w-4" />Exportar CSV
            </Button>
            <Button data-tour="relatorios-exportar" className="gradient-primary shadow-medium" onClick={handleExport} disabled={exportarDesabilitado} title={exportarDesabilitado ? "Aguarde carregar ou escolha um período com dados" : undefined}>
              <Download className="mr-2 h-4 w-4" />Exportar PDF
            </Button>
          </div>
        </div>

        <PainelOrdenavel tela="relatorios">

        <div data-bloco="fechamento" data-rotulo="Fechamento do dia">
        <FechamentoDia />
        </div>

        <div data-bloco="analises" data-rotulo="Análises do período" className="space-y-6">
        {loading ? (
          <div className="flex items-center justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
              <Card className="shadow-soft"><CardContent className="p-3 text-center"><p className="text-xl font-bold text-primary">{stats.osAbertas}</p><p className="text-[11px] text-muted-foreground">OS Abertas</p></CardContent></Card>
              <Card className="shadow-soft"><CardContent className="p-3 text-center"><p className="text-xl font-bold text-success">{stats.osConcluidas}</p><p className="text-[11px] text-muted-foreground">OS Concluídas</p></CardContent></Card>
              <Card className="shadow-soft"><CardContent className="p-3 text-center"><p className="text-xl font-bold text-success">{fmt(stats.faturamento)}</p><p className="text-[11px] text-muted-foreground">Faturamento</p></CardContent></Card>
              <Card className="shadow-soft"><CardContent className="p-3 text-center"><p className="text-xl font-bold text-destructive">{fmt(stats.despesas)}</p><p className="text-[11px] text-muted-foreground">Despesas</p></CardContent></Card>
              <Card className="shadow-soft"><CardContent className="p-3 text-center"><p className="text-xl font-bold">{stats.totalClientes}</p><p className="text-[11px] text-muted-foreground">Clientes</p></CardContent></Card>
              <Card className="shadow-soft"><CardContent className="p-3 text-center"><p className="text-xl font-bold">{stats.totalItensEstoque}</p><p className="text-[11px] text-muted-foreground">Itens Estoque</p></CardContent></Card>
            </div>

            {/* Charts Row */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* OS by Status Pie */}
              <Card className="shadow-soft">
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><FileText className="h-4 w-4 text-primary" />OS por Status</CardTitle></CardHeader>
                <CardContent>
                  {osByStatus.length === 0 ? (
                    <p className="text-center text-sm text-muted-foreground py-8">Nenhuma OS no período</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={280} debounce={1}>
                      <PieChart>
                        <Pie data={osByStatus} cx="50%" cy="50%" outerRadius={100} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                          {osByStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>

              {/* OS by Equipment Bar */}
              <Card className="shadow-soft">
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Zap className="h-4 w-4 text-primary" />OS por Equipamento</CardTitle></CardHeader>
                <CardContent>
                  {osByEquip.length === 0 ? (
                    <p className="text-center text-sm text-muted-foreground py-8">Nenhuma OS no período</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={280} debounce={1}>
                      <BarChart data={osByEquip}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Financial Chart */}
            {finData.length > 0 && (
              <Card className="shadow-soft">
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><DollarSign className="h-4 w-4 text-success" />Financeiro por Categoria</CardTitle></CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300} debounce={1}>
                    <BarChart data={finData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis />
                      <Tooltip formatter={(v: number) => fmt(v)} />
                      <Legend />
                      <Bar dataKey="receita" name="Receita" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="despesa" name="Despesa" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}

            {/* Tables Row */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Low Stock */}
              <Card className="shadow-soft overflow-hidden">
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="h-4 w-4 text-destructive" />Estoque Baixo</CardTitle></CardHeader>
                <CardContent className="p-0">
                  {lowStock.length === 0 ? (
                    <p className="text-center text-sm text-muted-foreground py-4">Todos os itens com estoque adequado</p>
                  ) : (
                    <>
                      <Table>
                        <TableHeader className="data-table-header-row"><TableRow><TableHead className="h-8 px-3 text-xs">Item</TableHead><TableHead className="h-8 px-3 text-xs text-center">Atual</TableHead><TableHead className="h-8 px-3 text-xs text-center">Mínimo</TableHead></TableRow></TableHeader>
                        <TableBody>
                          {lowStockPagination.items.map((i, idx) => (
                            <TableRow key={idx}>
                              <TableCell className="px-3 py-1.5 text-xs font-medium">{i.descricao}</TableCell>
                              <TableCell className="px-3 py-1.5 text-center"><Badge variant="destructive" className="px-1.5 py-0 text-[10px]">{i.quantidade}</Badge></TableCell>
                              <TableCell className="px-3 py-1.5 text-center text-xs">{i.estoque_minimo}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      <RecordPagination {...lowStockPagination} />
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Top Clients */}
              <Card className="shadow-soft overflow-hidden">
                <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4 text-primary" />Top 5 Clientes por OS</CardTitle></CardHeader>
                <CardContent className="p-0">
                  {topClientes.length === 0 ? (
                    <p className="text-center text-sm text-muted-foreground py-4">Nenhuma OS no período</p>
                  ) : (
                    <Table>
                      <TableHeader className="data-table-header-row"><TableRow><TableHead className="h-8 px-3 text-xs">Cliente</TableHead><TableHead className="h-8 px-3 text-xs text-center">Total OS</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {topClientes.map((c, idx) => (
                          <TableRow key={idx}>
                            <TableCell className="px-3 py-1.5 text-xs font-medium">{c.nome}</TableCell>
                            <TableCell className="px-3 py-1.5 text-center"><Badge className="px-1.5 py-0 text-[10px]">{c.total}</Badge></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
        </div>

        <div data-bloco="personalizado" data-rotulo="Relatório personalizado">
        <RelatorioPersonalizado />
        </div>
        </PainelOrdenavel>
      </div>
    </MainLayout>
  );
}
