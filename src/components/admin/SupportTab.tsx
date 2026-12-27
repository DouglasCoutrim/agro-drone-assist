import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Send, CheckCircle2, Inbox, RotateCcw, XCircle, PlayCircle } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/formatters';
import { EstadoErro } from '@/components/listagem/EstadoErro';

interface Ticket {
  id: string; organization_id: string; user_id: string; subject: string; category: string;
  status: string; created_at: string; updated_at: string;
}
interface Message {
  id: string; ticket_id: string; sender_id: string; message: string; is_admin_reply: boolean; created_at: string;
}

type TicketFilter = 'all' | 'open' | 'in_progress' | 'resolved' | 'closed';

const statusBadge = (s: string) => {
  const map: Record<string, string> = {
    open: 'bg-vc-red-light text-vc-red-text border-vc-red/20',
    in_progress: 'bg-vc-amber-light text-vc-amber-text border-vc-amber/20',
    resolved: 'bg-vc-green-light text-vc-green-text border-vc-green/20',
    closed: 'bg-muted text-muted-foreground border-border',
  };
  const label: Record<string, string> = {
    open: 'Aberto', in_progress: 'Em andamento', resolved: 'Resolvido', closed: 'Fechado',
  };
  return <Badge className={map[s] || ''}>{label[s] || s}</Badge>;
};

export default function SupportTab() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [orgs, setOrgs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [filter, setFilter] = useState<TicketFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const [t, o] = await Promise.all([
        supabase.from('support_tickets').select('*').order('updated_at', { ascending: false }),
        supabase.from('organizations').select('id,name'),
      ]);
      if (t.error) throw t.error;
      if (o.error) throw o.error;
      setTickets((t.data as Ticket[]) || []);
      const map: Record<string, string> = {};
      ((o.data as { id: string; name: string }[]) || []).forEach((x) => { map[x.id] = x.name; });
      setOrgs(map);
    } catch (err) {
      console.error('Erro ao carregar tickets:', err);
      toast.error(getErrorMessage(err));
      setErro(getErrorMessage(err));
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMessages = useCallback(async (ticketId: string) => {
    setMessagesLoading(true);
    setMessagesError(null);
    try {
      const { data, error } = await supabase
        .from('support_messages').select('*').eq('ticket_id', ticketId).order('created_at', { ascending: true });
      if (error) throw error;
      setMessages((data as Message[]) || []);
    } catch (err) {
      console.error('Erro ao carregar mensagens:', err);
      setMessagesError(getErrorMessage(err));
      setMessages([]);
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  useEffect(() => { fetchTickets(); }, [fetchTickets]);
  useEffect(() => {
    if (selectedId) fetchMessages(selectedId);
    else setMessages([]);
  }, [selectedId, fetchMessages]);

  const counts = useMemo(() => tickets.reduce((acc, t) => {
    acc.all += 1;
    if (t.status in acc) acc[t.status as TicketFilter] += 1;
    return acc;
  }, { all: 0, open: 0, in_progress: 0, resolved: 0, closed: 0 }), [tickets]);

  const filtered = useMemo(
    () => tickets.filter((t) => filter === 'all' || t.status === filter),
    [tickets, filter],
  );

  const selected = tickets.find((t) => t.id === selectedId) || null;

  const changeStatus = async (status: string, successMsg: string) => {
    if (!selected) return;
    setUpdatingStatus(true);
    const { error } = await supabase
      .from('support_tickets')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', selected.id);
    setUpdatingStatus(false);
    if (error) return toast.error(getErrorMessage(error));
    toast.success(successMsg);
    await fetchTickets();
  };

  const sendReply = async () => {
    if (!selected || !reply.trim() || !user) return;
    setSending(true);
    try {
      const { error: mErr } = await supabase.from('support_messages').insert({
        ticket_id: selected.id, sender_id: user.id, message: reply.trim(), is_admin_reply: true,
      });
      if (mErr) throw mErr;
      const patch = selected.status === 'open'
        ? { status: 'in_progress', updated_at: new Date().toISOString() }
        : { updated_at: new Date().toISOString() };
      const { error: tErr } = await supabase.from('support_tickets').update(patch).eq('id', selected.id);
      if (tErr) throw tErr;
      setReply('');
      toast.success('Resposta enviada.');
      await Promise.all([fetchTickets(), fetchMessages(selected.id)]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  if (erro) return <EstadoErro mensagem={`Não foi possível carregar os tickets. ${erro}`} aoTentarNovamente={fetchTickets} />;

  return (
    <Card>
      <CardContent className="p-0">
        <div className="grid min-h-[600px] grid-cols-1 md:grid-cols-[320px_1fr]">
          {/* Lista */}
          <div className="border-b md:border-b-0 md:border-r">
            <div className="flex flex-col gap-2 border-b p-3">
              <p className="text-sm font-medium">
                Tickets ({filtered.length}{filter !== 'all' ? ` de ${tickets.length}` : ''})
              </p>
              <Select value={filter} onValueChange={(v) => setFilter(v as TicketFilter)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos ({counts.all})</SelectItem>
                  <SelectItem value="open">Abertos ({counts.open})</SelectItem>
                  <SelectItem value="in_progress">Em andamento ({counts.in_progress})</SelectItem>
                  <SelectItem value="resolved">Resolvidos ({counts.resolved})</SelectItem>
                  <SelectItem value="closed">Fechados ({counts.closed})</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <ScrollArea className="h-[500px] md:h-[560px]">
              {filtered.length === 0 && (
                <div className="p-8 text-center text-muted-foreground">
                  <Inbox className="mx-auto mb-2 h-8 w-8 opacity-50" />
                  <p className="text-sm">Nenhum ticket nesse filtro</p>
                </div>
              )}
              {filtered.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className={cn(
                    'w-full border-b p-3 text-left transition-colors hover:bg-muted/50',
                    selectedId === t.id && 'bg-muted',
                  )}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{t.subject}</p>
                    {statusBadge(t.status)}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{orgs[t.organization_id] || '—'}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {new Date(t.updated_at).toLocaleString('pt-BR')}
                  </p>
                </button>
              ))}
            </ScrollArea>
          </div>

          {/* Detalhe */}
          <div className="flex flex-col">
            {!selected ? (
              <div className="flex flex-1 items-center justify-center text-muted-foreground">
                <div className="text-center">
                  <Inbox className="mx-auto mb-2 h-10 w-10 opacity-40" />
                  <p className="text-sm">Selecione um ticket para visualizar</p>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate font-semibold">{selected.subject}</h3>
                      {statusBadge(selected.status)}
                      <Badge variant="outline" className="text-xs capitalize">{selected.category}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {orgs[selected.organization_id] || '—'} · aberto em {new Date(selected.created_at).toLocaleString('pt-BR')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.status === 'open' && (
                      <Button size="sm" variant="outline" onClick={() => changeStatus('in_progress', 'Ticket em andamento')} disabled={updatingStatus}>
                        <PlayCircle className="mr-1.5 h-4 w-4" />Assumir
                      </Button>
                    )}
                    {['open', 'in_progress'].includes(selected.status) && (
                      <Button size="sm" variant="outline" onClick={() => changeStatus('resolved', 'Ticket marcado como resolvido')} disabled={updatingStatus}>
                        <CheckCircle2 className="mr-1.5 h-4 w-4" />Resolver
                      </Button>
                    )}
                    {['open', 'in_progress', 'resolved'].includes(selected.status) && (
                      <Button size="sm" variant="ghost" onClick={() => changeStatus('closed', 'Ticket fechado')} disabled={updatingStatus}>
                        <XCircle className="mr-1.5 h-4 w-4" />Fechar
                      </Button>
                    )}
                    {['resolved', 'closed'].includes(selected.status) && (
                      <Button size="sm" variant="outline" onClick={() => changeStatus('open', 'Ticket reaberto')} disabled={updatingStatus}>
                        <RotateCcw className="mr-1.5 h-4 w-4" />Reabrir
                      </Button>
                    )}
                  </div>
                </div>

                <ScrollArea className="flex-1 p-4">
                  {messagesLoading ? (
                    <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
                  ) : messagesError ? (
                    <EstadoErro mensagem={messagesError} aoTentarNovamente={() => fetchMessages(selected.id)} />
                  ) : (
                    <div className="space-y-3">
                      {messages.map((m) => (
                        <div key={m.id} className={cn('flex', m.is_admin_reply ? 'justify-end' : 'justify-start')}>
                          <div className={cn(
                            'max-w-[80%] rounded-lg px-3 py-2 text-sm',
                            m.is_admin_reply ? 'bg-primary text-primary-foreground' : 'bg-muted',
                          )}>
                            <p className="whitespace-pre-wrap break-words">{m.message}</p>
                            <p className="mt-1 text-[10px] opacity-70">
                              {m.is_admin_reply ? 'Suporte' : 'Cliente'} · {new Date(m.created_at).toLocaleString('pt-BR')}
                            </p>
                          </div>
                        </div>
                      ))}
                      {messages.length === 0 && (
                        <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma mensagem ainda</p>
                      )}
                    </div>
                  )}
                </ScrollArea>

                <div className="space-y-2 border-t p-3">
                  <Textarea
                    placeholder="Digite sua resposta..."
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    rows={3}
                    maxLength={2000}
                  />
                  <div className="flex justify-end">
                    <Button onClick={sendReply} disabled={sending || !reply.trim()}>
                      {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                      Enviar resposta
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
