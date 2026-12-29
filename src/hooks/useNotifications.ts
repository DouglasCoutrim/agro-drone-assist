import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { patchItem, removeItem, runOptimistic } from "@/lib/optimistic";

export interface Notification {
  id: string;
  user_id: string;
  organization_id: string | null;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export function useNotifications(limit = 50) {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      setItems((data || []) as Notification[]);
    } catch (err) {
      console.error("Erro ao carregar notificações:", err);
      toast.error("Não foi possível carregar as notificações. Tente novamente.");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [user, limit]);

  useEffect(() => {
    if (!user) return;
    load();
    // Polling removido: evita re-renderizações periódicas que desmontavam formulários abertos.
    // Recarregamento manual via `reload()` quando necessário.
  }, [user, load, limit]);

  const unread = items.filter((n) => !n.read_at).length;

  const markAsRead = async (id: string) => {
    const now = new Date().toISOString();
    await runOptimistic({
      snapshot: items,
      optimistic: () => setItems((prev) => patchItem(prev, id, { read_at: now })),
      commit: () => supabase.from("notifications").update({ read_at: now }).eq("id", id),
      revert: setItems,
      onError: () => toast.error("Não foi possível marcar como lida. A notificação voltou ao estado anterior."),
    });
  };

  const markAllAsRead = async () => {
    if (!user) return;
    const now = new Date().toISOString();
    await runOptimistic({
      snapshot: items,
      optimistic: () => setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now }))),
      commit: () => supabase.from("notifications").update({ read_at: now }).eq("user_id", user.id).is("read_at", null),
      revert: setItems,
      onError: () => toast.error("Não foi possível marcar todas como lidas. Nada foi alterado."),
    });
  };

  const remove = async (id: string) => {
    await runOptimistic({
      snapshot: items,
      optimistic: () => setItems((prev) => removeItem(prev, id)),
      commit: () => supabase.from("notifications").delete().eq("id", id),
      revert: setItems,
      onError: () => toast.error("Não foi possível excluir a notificação. Ela voltou para a lista."),
    });
  };

  return { items, unread, loading, markAsRead, markAllAsRead, remove, reload: load };
}
