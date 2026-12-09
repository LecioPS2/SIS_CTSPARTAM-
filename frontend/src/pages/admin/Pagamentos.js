import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { brl, fmtDate } from '../../lib/api';
import { toast } from 'sonner';
import { Button, Input, Select, Field, Card, Modal, Th, Td, PageHeader, Badge, Empty, StatCard } from '../../components/ui';
import {
  Plus,
  Pencil,
  CheckCircle2,
  Trash2,
  Download,
  AlertCircle,
  CheckCircle,
  Clock,
  Printer,
  FileText,
  ArrowUpCircle,
  ArrowDownCircle,
  Wallet,
  Users,
  Calendar,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useSearch } from '../../context/SearchContext';

const empty = { type: 'entrada', description: '', studentId: '', planId: '', amount: '', dueDate: '', status: 'pendente', method: '', installments: 1 };

const MONTH_NAMES_FULL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const MONTH_NAMES_SHORT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

function formatMonthLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES_FULL[parseInt(m, 10) - 1]} de ${y}`;
}

function formatMonthShort(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES_SHORT[parseInt(m, 10) - 1]}/${y.slice(2)}`;
}

function daysOverdue(dueDateStr, todayIso) {
  if (!dueDateStr || dueDateStr >= todayIso) return 0;
  const [dy, dm, dd] = dueDateStr.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const due = new Date(dy, dm - 1, dd);
  const now = new Date(ty, tm - 1, td);
  return Math.max(0, Math.round((now - due) / 86400000));
}

export default function Financeiro() {
  const navigate = useNavigate();
  const [payments, setPayments] = useState([]);
  const [alunos, setAlunos] = useState([]);
  const [plans, setPlans] = useState([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [reportModal, setReportModal] = useState(false);
  const [form, setForm] = useState(empty);

  const nowDate = new Date();
  const currentMonthStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}`;
  const todayIso = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;

  // Controle de período: 'mes' (mês selecionado), 'ate_hoje' (acumulado de meses anteriores até o mês atual), 'todos' (geral incluindo futuros)
  const [periodMode, setPeriodMode] = useState('mes');
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [filter, setFilter] = useState('todos');
  const [sortBy, setSortBy] = useState('due_asc');
  const [studentSearch, setStudentSearch] = useState('');
  const [showStudentList, setShowStudentList] = useState(false);
  const { searchTerm } = useSearch();

  const load = () => {
    api.get('/payments').then((r) => setPayments(r.data)).catch(console.error);
    api.get('/users?role=aluno').then((r) => setAlunos(r.data)).catch(console.error);
    api.get('/plans').then((r) => setPlans(r.data)).catch(console.error);
  };

  useEffect(() => { load(); }, []);

  // Status efetivo: mensalidade não paga com vencimento anterior a hoje é automaticamente considerada atrasada/inadimplente
  const getEffectiveStatus = (p) => {
    if (p.status === 'pago') return 'pago';
    if (p.status === 'atrasado') return 'atrasado';
    if (p.dueDate && p.dueDate < todayIso) return 'atrasado';
    return 'pendente';
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      if (form.type === 'entrada' && form.installments > 1) {
        const promises = [];
        const [year, month, day] = form.dueDate.split('-');
        for (let i = 0; i < form.installments; i++) {
          const mDate = new Date(year, parseInt(month, 10) - 1 + i, day);
          const yyyy = mDate.getFullYear();
          const mm = String(mDate.getMonth() + 1).padStart(2, '0');
          const dd = String(mDate.getDate()).padStart(2, '0');
          const fDate = `${yyyy}-${mm}-${dd}`;
          const description = form.description || `Mensalidade (${i + 1}/${form.installments})`;
          const p = {
            ...form,
            amount: Number(form.amount),
            planId: form.type === 'entrada' && form.planId ? form.planId : null,
            studentId: form.type === 'entrada' && form.studentId ? form.studentId : null,
            dueDate: fDate,
            description,
          };
          promises.push(api.post('/payments', p));
        }
        await Promise.all(promises);
      } else {
        const payload = {
          ...form,
          amount: Number(form.amount),
          planId: form.type === 'entrada' && form.planId ? form.planId : null,
          studentId: form.type === 'entrada' && form.studentId ? form.studentId : null,
          description: form.type === 'saida' ? form.description : null,
        };
        if (editing) {
          await api.put(`/payments/${editing.id}`, payload);
        } else {
          await api.post('/payments', payload);
        }
      }
      toast.success(editing ? 'Lançamento atualizado' : 'Lançamento salvo');
      setModal(false);
      setForm(empty);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erro ao salvar');
    }
  };

  const markPaid = async (id) => {
    await api.put(`/payments/${id}`, { status: 'pago' });
    toast.success('Lançamento baixado com sucesso');
    load();
  };

  const remove = async (id) => {
    if (!window.confirm('Excluir este lançamento?')) return;
    await api.delete(`/payments/${id}`);
    toast.success('Lançamento excluído');
    load();
  };

  const openEdit = (p) => {
    setEditing(p);
    setStudentSearch(p.studentId?.name || '');
    setShowStudentList(false);
    setForm({
      ...p,
      studentId: p.studentId?.id || p.studentId || '',
      planId: p.planId?.id || p.planId || '',
      installments: 1,
    });
    setModal(true);
  };

  const set = (k) => (e) => {
    const v = e.target.value;
    if (k === 'studentId') {
      const student = alunos.find((a) => a.id === v);
      if (student) {
        let newForm = { ...form, studentId: v };
        if (student.planId) {
          const planIdStr = typeof student.planId === 'object' ? student.planId.id : student.planId;
          newForm.planId = planIdStr;
          const plan = plans.find((p) => p.id === planIdStr);
          if (plan) newForm.amount = plan.price;
        }
        if (student.paymentDueDate) {
          const dueDay = parseInt(student.paymentDueDate, 10);
          const today = new Date();
          let targetMonth = today.getMonth();
          let targetYear = today.getFullYear();
          if (today.getDate() > dueDay) {
            targetMonth++;
            if (targetMonth > 11) {
              targetMonth = 0;
              targetYear++;
            }
          }
          const nextDue = new Date(targetYear, targetMonth, dueDay);
          const yyyy = nextDue.getFullYear();
          const mm = String(nextDue.getMonth() + 1).padStart(2, '0');
          const dd = String(nextDue.getDate()).padStart(2, '0');
          newForm.dueDate = `${yyyy}-${mm}-${dd}`;
        }
        setForm(newForm);
      } else {
        setForm({ ...form, [k]: v });
      }
    } else if (k === 'planId') {
      const plan = plans.find((p) => p.id === v);
      setForm({ ...form, planId: v, amount: plan ? plan.price : form.amount });
    } else {
      setForm({ ...form, [k]: v });
    }
  };

  // Lista ordenada de todos os meses disponíveis no banco (+ mês atual) com resumo rápido de pendências
  const monthsSummary = useMemo(() => {
    const map = {};
    map[currentMonthStr] = { ym: currentMonthStr, total: 0, paid: 0, unpaid: 0, overdue: 0 };

    payments.forEach((p) => {
      if (!p.dueDate || p.dueDate.length < 7) return;
      const ym = p.dueDate.slice(0, 7);
      if (!map[ym]) map[ym] = { ym, total: 0, paid: 0, unpaid: 0, overdue: 0 };
      map[ym].total++;
      const eff = p.status === 'pago' ? 'pago' : (p.status === 'atrasado' || p.dueDate < todayIso ? 'atrasado' : 'pendente');
      if (eff === 'pago') map[ym].paid++;
      else {
        map[ym].unpaid++;
        if (eff === 'atrasado') map[ym].overdue++;
      }
    });

    return Object.values(map).sort((a, b) => a.ym.localeCompare(b.ym));
  }, [payments, currentMonthStr, todayIso]);

  const currentMonthIdx = monthsSummary.findIndex((m) => m.ym === selectedMonth);

  const stepMonth = (delta) => {
    if (monthsSummary.length === 0) return;
    const nextIdx = currentMonthIdx + delta;
    if (nextIdx >= 0 && nextIdx < monthsSummary.length) {
      setPeriodMode('mes');
      setSelectedMonth(monthsSummary[nextIdx].ym);
    }
  };

  // Pagamentos filtrados pelo período selecionado
  const periodPayments = useMemo(() => {
    if (periodMode === 'todos') return payments;
    if (periodMode === 'ate_hoje') {
      return payments.filter((p) => p.dueDate && p.dueDate.slice(0, 7) <= currentMonthStr);
    }
    return payments.filter((p) => p.dueDate && p.dueDate.startsWith(selectedMonth));
  }, [payments, periodMode, selectedMonth, currentMonthStr]);

  // Label amigável do período ativo
  const periodLabel =
    periodMode === 'todos'
      ? 'Todos os Meses (Geral)'
      : periodMode === 'ate_hoje'
      ? `Acumulado até ${formatMonthLabel(currentMonthStr)}`
      : formatMonthLabel(selectedMonth);

  // Indicadores financeiros dinâmicos para o período selecionado
  const periodEntradas = periodPayments.filter((p) => p.type !== 'saida');
  const periodSaidas = periodPayments.filter((p) => p.type === 'saida');

  const paidEntradas = periodEntradas.filter((p) => getEffectiveStatus(p) === 'pago');
  const totalEntradas = paidEntradas.reduce((a, p) => a + p.amount, 0);
  const totalPrevistoEntradas = periodEntradas.reduce((a, p) => a + p.amount, 0);
  const pctRecebido = totalPrevistoEntradas > 0 ? Math.round((totalEntradas / totalPrevistoEntradas) * 100) : 0;

  const paidSaidas = periodSaidas.filter((p) => getEffectiveStatus(p) === 'pago');
  const totalSaidas = paidSaidas.reduce((a, p) => a + p.amount, 0);
  const saldoLiquido = totalEntradas - totalSaidas;

  const overdueEntradas = periodEntradas.filter((p) => getEffectiveStatus(p) === 'atrasado');
  const totalInadimplente = overdueEntradas.reduce((a, p) => a + p.amount, 0);

  const upcomingEntradas = periodEntradas.filter((p) => getEffectiveStatus(p) === 'pendente');
  const totalAVencer = upcomingEntradas.reduce((a, p) => a + p.amount, 0);

  // Alunas únicas no período selecionado (quantas pagas vs quantas com pendência)
  const studentStatusMap = new Map();
  periodEntradas.forEach((p) => {
    const sid = typeof p.studentId === 'object' ? p.studentId?._id || p.studentId?.id : p.studentId;
    if (!sid) return;
    const eff = getEffectiveStatus(p);
    const prev = studentStatusMap.get(sid);
    if (!prev) {
      studentStatusMap.set(sid, eff === 'pago' ? 'ok' : 'open');
    } else if (eff !== 'pago') {
      studentStatusMap.set(sid, 'open');
    }
  });
  const totalAlunasPeriodo = studentStatusMap.size;
  const alunasComPendencia = Array.from(studentStatusMap.values()).filter((v) => v === 'open').length;
  const alunasEmDia = totalAlunasPeriodo - alunasComPendencia;

  // Contagens das abas dentro do período
  const tabCounts = {
    todos: periodPayments.length,
    pagos: periodPayments.filter((p) => getEffectiveStatus(p) === 'pago').length,
    em_aberto: periodPayments.filter((p) => getEffectiveStatus(p) !== 'pago').length,
    inadimplentes: periodPayments.filter((p) => getEffectiveStatus(p) === 'atrasado').length,
    a_vencer: periodPayments.filter((p) => getEffectiveStatus(p) === 'pendente').length,
  };

  // Total global de atrasados de meses anteriores (alerta rápido caso esteja no mês atual e haja pendências passadas!)
  const pastMonthsUnpaidCount = useMemo(() => {
    return payments.filter((p) => p.type !== 'saida' && p.status !== 'pago' && p.dueDate && p.dueDate.slice(0, 7) < currentMonthStr).length;
  }, [payments, currentMonthStr]);

  const filteredPayments = periodPayments
    .filter((p) => {
      const eff = getEffectiveStatus(p);
      if (filter === 'todos') return true;
      if (filter === 'pagos') return eff === 'pago';
      if (filter === 'em_aberto') return eff !== 'pago';
      if (filter === 'inadimplentes') return eff === 'atrasado';
      if (filter === 'a_vencer') return eff === 'pendente';
      return true;
    })
    .filter((p) => {
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      const nameMatch = p.studentId?.name?.toLowerCase().includes(term);
      const descMatch = p.description?.toLowerCase().includes(term);
      const planMatch = p.planId?.name?.toLowerCase().includes(term);
      return nameMatch || descMatch || planMatch;
    })
    .sort((a, b) => {
      if (sortBy === 'due_asc') return (a.dueDate || '').localeCompare(b.dueDate || '');
      if (sortBy === 'due_desc') return (b.dueDate || '').localeCompare(a.dueDate || '');
      if (sortBy === 'name_asc') {
        const na = a.type === 'saida' ? (a.description || '') : (a.studentId?.name || '');
        const nb = b.type === 'saida' ? (b.description || '') : (b.studentId?.name || '');
        return na.localeCompare(nb);
      }
      if (sortBy === 'amount_desc') return (b.amount || 0) - (a.amount || 0);
      return 0;
    });

  const statusTone = { pago: 'ok', pendente: 'warn', atrasado: 'danger' };

  const filterLabels = {
    todos: 'Todos',
    pagos: 'Pagos',
    em_aberto: 'Em Aberto (Pendentes)',
    inadimplentes: 'Inadimplentes (Atrasados)',
    a_vencer: 'A Vencer',
  };

  const exportCSV = () => {
    const token = localStorage.getItem('token');
    const baseUrl = process.env.REACT_APP_BACKEND_URL || '';

    const params = new URLSearchParams();
    if (filter === 'pagos') params.set('status', 'pago');
    else if (filter === 'em_aberto') params.set('status', 'em_aberto');
    else if (filter === 'inadimplentes') params.set('status', 'atrasado');
    else if (filter === 'a_vencer') params.set('status', 'pendente');

    if (periodMode === 'mes') {
      params.set('from', `${selectedMonth}-01`);
      params.set('to', `${selectedMonth}-31`);
    } else if (periodMode === 'ate_hoje') {
      params.set('to', `${currentMonthStr}-31`);
    }

    const qs = params.toString() ? `?${params.toString()}` : '';
    const url = `${baseUrl}/api/reports/payments/csv${qs}`;
    fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        const periodSlug = periodMode === 'mes' ? selectedMonth : periodMode;
        a.download = `relatorio_financeiro_${periodSlug}_${filter}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
        toast.success('Relatório exportado!');
      })
      .catch(() => toast.error('Erro ao exportar'));
  };

  return (
    <div data-testid="admin-financeiro-page" className="fade-up">
      <PageHeader
        title="Financeiro"
        subtitle={`Controle completo de fluxo de caixa · Exibindo: ${periodLabel}`}
        action={
          <div className="flex flex-wrap gap-3 justify-end">
            <Button variant="ghost" onClick={exportCSV}>
              <Download size={15} className="inline mr-2" />
              Exportar CSV
            </Button>
            <Button variant="ghost" onClick={() => setReportModal(true)}>
              <FileText size={15} className="inline mr-2" />
              Gerar Relatório
            </Button>
            <Button onClick={() => { setEditing(null); setForm(empty); setStudentSearch(''); setShowStudentList(false); setModal(true); }}>
              <Plus size={15} className="inline mr-2" />
              Novo Lançamento
            </Button>
          </div>
        }
      />

      {/* BARRA DE SELEÇÃO DE PERÍODO E MESES */}
      <Card className="mb-6 p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Modos de visualização */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5 mr-1">
              <Calendar size={14} className="text-accent" /> Período:
            </span>
            <button
              type="button"
              onClick={() => setPeriodMode('mes')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
                periodMode === 'mes' ? 'bg-accent text-white shadow' : 'bg-surface text-muted hover:text-white border border-line'
              }`}
            >
              Por Mês
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('ate_hoje')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 ${
                periodMode === 'ate_hoje' ? 'bg-accent text-white shadow' : 'bg-surface text-muted hover:text-white border border-line'
              }`}
              title="Exibe todos os lançamentos desde o início até o mês atual (ideal para ver pendências acumuladas)"
            >
              Até o Mês Atual
              {pastMonthsUnpaidCount > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${periodMode === 'ate_hoje' ? 'bg-black/30 text-white' : 'bg-danger/20 text-danger'}`}>
                  +{pastMonthsUnpaidCount} ant.
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('todos')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors ${
                periodMode === 'todos' ? 'bg-accent text-white shadow' : 'bg-surface text-muted hover:text-white border border-line'
              }`}
            >
              Todos os Meses ({payments.length})
            </button>
          </div>

          {/* Navegador de Mês específico */}
          {periodMode === 'mes' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                disabled={currentMonthIdx <= 0}
                className="p-2 rounded-lg bg-surface border border-line text-white hover:border-accent disabled:opacity-30 transition-colors"
                title="Mês anterior"
              >
                <ChevronLeft size={16} />
              </button>
              <Select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-w-[190px] font-semibold"
                data-testid="financeiro-month-select"
              >
                {monthsSummary.map((m) => (
                  <option key={m.ym} value={m.ym}>
                    {formatMonthLabel(m.ym)} {m.ym === currentMonthStr ? '(Atual)' : ''}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                disabled={currentMonthIdx < 0 || currentMonthIdx >= monthsSummary.length - 1}
                className="p-2 rounded-lg bg-surface border border-line text-white hover:border-accent disabled:opacity-30 transition-colors"
                title="Próximo mês"
              >
                <ChevronRight size={16} />
              </button>
              {selectedMonth !== currentMonthStr && (
                <button
                  type="button"
                  onClick={() => setSelectedMonth(currentMonthStr)}
                  className="px-3 py-2 rounded-lg bg-surface border border-line text-xs font-semibold text-muted hover:text-white transition-colors whitespace-nowrap"
                >
                  Hoje
                </button>
              )}
            </div>
          )}
        </div>

        {/* Linha rápida de meses com indicador visual de pendências */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2 border-t border-line/50">
          {monthsSummary.map((m) => {
            const isSelected = periodMode === 'mes' && selectedMonth === m.ym;
            const isPastOrCurrent = m.ym <= currentMonthStr;
            const allPaid = isPastOrCurrent && m.total > 0 && m.unpaid === 0;
            const hasOverdue = m.overdue > 0;
            return (
              <button
                key={m.ym}
                type="button"
                onClick={() => { setPeriodMode('mes'); setSelectedMonth(m.ym); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap border ${
                  isSelected
                    ? 'bg-accent text-white border-accent shadow-md shadow-accent/25'
                    : m.ym === currentMonthStr
                    ? 'bg-surface text-white border-accent/40 hover:border-accent'
                    : 'bg-surface/60 text-muted border-line hover:text-white hover:border-line'
                }`}
                title={`${formatMonthLabel(m.ym)}: ${m.paid} pagos · ${m.unpaid} em aberto`}
              >
                <span>{formatMonthShort(m.ym)}</span>
                {allPaid && (
                  <CheckCircle size={12} className={isSelected ? 'text-white' : 'text-ok'} />
                )}
                {!allPaid && hasOverdue && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      isSelected ? 'bg-black/30 text-white' : 'bg-danger/20 text-danger'
                    }`}
                  >
                    {m.overdue}
                  </span>
                )}
                {!allPaid && !hasOverdue && isPastOrCurrent && m.unpaid > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      isSelected ? 'bg-black/30 text-white' : 'bg-warn/20 text-warn'
                    }`}
                  >
                    {m.unpaid}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {/* ALERTA DE PENDÊNCIAS DE MESES ANTERIORES (quando olhando apenas o mês atual) */}
      {periodMode === 'mes' && selectedMonth === currentMonthStr && pastMonthsUnpaidCount > 0 && (
        <div className="mb-6 bg-danger/10 border border-danger/30 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertCircle size={18} className="text-danger shrink-0" />
            <p className="text-xs sm:text-sm text-white/90">
              Existem <strong className="text-danger">{pastMonthsUnpaidCount} mensalidade(s) em aberto de meses anteriores</strong>. Você pode clicar em cada mês acima (em vermelho) ou ver todas acumuladas.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => { setPeriodMode('ate_hoje'); setFilter('inadimplentes'); }}
            className="shrink-0 text-xs"
          >
            Ver Todos os Atrasados
          </Button>
        </div>
      )}

      {/* INDICADORES DO PERÍODO SELECIONADO */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-8">
        <StatCard
          label="Entradas (Pagas)"
          value={brl(totalEntradas)}
          subtext={`${paidEntradas.length} de ${periodEntradas.length} pagas (${pctRecebido}%)`}
          icon={ArrowUpCircle}
        />
        <StatCard
          label="Saídas (Pagas)"
          value={brl(totalSaidas)}
          subtext={`${periodSaidas.length} despesa(s) no período`}
          icon={ArrowDownCircle}
          accent
        />
        <StatCard
          label="Saldo Líquido"
          value={brl(saldoLiquido)}
          subtext={`Previsto: ${brl(totalPrevistoEntradas)}`}
          icon={Wallet}
        />
        <StatCard
          label="Inadimplentes (Atrasados)"
          value={brl(totalInadimplente)}
          subtext={`${overdueEntradas.length} vencida(s) · ${brl(totalAVencer)} a vencer`}
          icon={AlertCircle}
          accent
        />
        <StatCard
          label={periodMode === 'todos' ? 'Alunas no Financeiro' : 'Alunas no Período'}
          value={totalAlunasPeriodo}
          subtext={`${alunasEmDia} em dia · ${alunasComPendencia} em aberto · ${alunos.length} cad.`}
          icon={Users}
        />
      </div>

      {/* TABELA DE LANÇAMENTOS */}
      <Card>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 border-b border-line">
          <div className="flex gap-2 overflow-x-auto pb-1 md:pb-0">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'pagos', label: 'Pagos' },
              { id: 'em_aberto', label: 'Em Aberto' },
              { id: 'inadimplentes', label: 'Atrasados' },
              { id: 'a_vencer', label: 'A Vencer' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-2 text-xs font-bold rounded-lg uppercase tracking-wider transition-colors whitespace-nowrap ${
                  filter === tab.id ? 'bg-accent text-white' : 'text-muted hover:bg-surface hover:text-white'
                }`}
              >
                {tab.label}
                <span className="ml-2 text-[11px] bg-black/25 px-2 py-0.5 rounded-full">
                  {tabCounts[tab.id]}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] uppercase tracking-wider text-muted hidden sm:inline">Ordenar:</span>
            <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="text-xs py-1.5 w-44">
              <option value="due_asc">Vencimento (mais antigo)</option>
              <option value="due_desc">Vencimento (mais recente)</option>
              <option value="name_asc">Aluna / Ref. (A-Z)</option>
              <option value="amount_desc">Maior Valor</option>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto min-h-[300px]">
          {filteredPayments.length === 0 ? (
            <div className="flex items-center justify-center h-full min-h-[300px]">
              <Empty
                title="Nenhum registro"
                subtitle={`Nenhum lançamento encontrado em "${filterLabels[filter]}" para ${periodLabel}.`}
              />
            </div>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-line/50 text-muted bg-surface/10">
                  <Th>Tipo</Th>
                  <Th>Referência</Th>
                  <Th>Valor</Th>
                  <Th>Vencimento</Th>
                  <Th>Status</Th>
                  <Th>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/30">
                {filteredPayments.map((p) => {
                  const effStatus = getEffectiveStatus(p);
                  const lateDays = effStatus === 'atrasado' ? daysOverdue(p.dueDate, todayIso) : 0;
                  const studentId = p.studentId?.id || p.studentId?._id;
                  return (
                    <tr key={p.id} className="hover:bg-surface/30 transition-colors">
                      <Td>
                        <Badge tone={p.type === 'saida' ? 'danger' : 'ok'} className="flex items-center gap-1 w-fit">
                          {p.type === 'saida' ? <ArrowDownCircle size={12} /> : <ArrowUpCircle size={12} />}
                          {p.type === 'saida' ? 'Saída' : 'Entrada'}
                        </Badge>
                      </Td>
                      <Td>
                        {p.type !== 'saida' ? (
                          <div>
                            {studentId ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/alunos/${studentId}`)}
                                className="font-semibold text-white/90 hover:text-accent transition-colors text-left"
                                title="Abrir perfil da aluna"
                              >
                                {p.studentId?.name || '—'}
                              </button>
                            ) : (
                              <p className="font-semibold text-white/90">{p.studentId?.name || '—'}</p>
                            )}
                            <p className="text-xs text-muted mt-0.5">
                              {p.planId?.name || p.description || 'Mensalidade'}
                            </p>
                          </div>
                        ) : (
                          <p className="font-semibold text-white/90">{p.description || 'Despesa Geral'}</p>
                        )}
                      </Td>
                      <Td>
                        <p className="font-bold">{brl(p.amount)}</p>
                      </Td>
                      <Td>
                        <p className="text-white/90">{fmtDate(p.dueDate)}</p>
                        {lateDays > 0 && (
                          <p className="text-[11px] text-danger font-medium mt-0.5">
                            Atrasado há {lateDays} dia{lateDays > 1 ? 's' : ''}
                          </p>
                        )}
                      </Td>
                      <Td>
                        <div>
                          <Badge tone={statusTone[effStatus]} className="flex items-center gap-1 w-fit">
                            {effStatus === 'pago' ? <CheckCircle size={12} /> : effStatus === 'atrasado' ? <AlertCircle size={12} /> : <Clock size={12} />}
                            {effStatus === 'atrasado' ? 'Atrasado' : effStatus === 'pago' ? 'Pago' : 'Pendente'}
                          </Badge>
                          {effStatus === 'pago' && (p.paidAt || p.method) && (
                            <p className="text-[11px] text-muted mt-1">
                              {p.paidAt ? `Pago em ${fmtDate(p.paidAt)}` : ''}
                              {p.paidAt && p.method ? ' · ' : ''}
                              {p.method || ''}
                            </p>
                          )}
                        </div>
                      </Td>
                      <Td>
                        <div className="flex gap-2">
                          {effStatus !== 'pago' && (
                            <button onClick={() => markPaid(p.id)} className="p-2 text-ok hover:bg-ok/10 rounded-lg transition-colors" title="Marcar como Pago">
                              <CheckCircle2 size={16} />
                            </button>
                          )}
                          <button onClick={() => openEdit(p)} className="p-2 text-muted hover:text-white hover:bg-surface rounded-lg transition-colors" title="Editar">
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => remove(p.id)} className="p-2 text-muted hover:text-accent hover:bg-accent/10 rounded-lg transition-colors" title="Excluir">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* MODAL NOVO / EDITAR LANÇAMENTO */}
      <Modal open={modal} onClose={() => { setModal(false); setEditing(null); }} title={editing ? 'Editar Lançamento' : 'Novo Lançamento'} disableOutsideClick>
        <form onSubmit={save} className="space-y-4">
          <div className="flex bg-surface p-1 rounded-lg gap-1 mb-4">
            <button type="button" onClick={() => setForm({ ...empty, type: 'entrada' })} className={`flex-1 py-2 text-sm font-bold uppercase tracking-wider rounded-md transition-colors ${form.type === 'entrada' ? 'bg-ok text-white shadow' : 'text-muted hover:text-white'}`}>
              Recebimento
            </button>
            <button type="button" onClick={() => setForm({ ...empty, type: 'saida' })} className={`flex-1 py-2 text-sm font-bold uppercase tracking-wider rounded-md transition-colors ${form.type === 'saida' ? 'bg-danger text-white shadow' : 'text-muted hover:text-white'}`}>
              Despesa
            </button>
          </div>

          {form.type === 'entrada' ? (
            <>
              <Field label="Aluna">
                <div className="relative">
                  <Input
                    value={studentSearch}
                    onChange={(e) => { setStudentSearch(e.target.value); setShowStudentList(true); }}
                    onFocus={() => setShowStudentList(true)}
                    placeholder="Digite o nome da aluna..."
                    autoComplete="off"
                  />
                  {form.studentId && !showStudentList && (
                    <button type="button" onClick={() => { set('studentId')({ target: { value: '' } }); setStudentSearch(''); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-white text-xs">✕</button>
                  )}
                  {showStudentList && (
                    <div className="absolute z-50 w-full mt-1 bg-card border border-line rounded-lg shadow-xl max-h-48 overflow-y-auto">
                      {alunos.filter((a) => a.name.toLowerCase().includes(studentSearch.toLowerCase())).length === 0 ? (
                        <div className="p-3 text-muted text-sm">Nenhuma aluna encontrada</div>
                      ) : (
                        alunos.filter((a) => a.name.toLowerCase().includes(studentSearch.toLowerCase())).map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              set('studentId')({ target: { value: a.id } });
                              setStudentSearch(a.name);
                              setShowStudentList(false);
                            }}
                            className={`w-full text-left px-4 py-2.5 text-sm hover:bg-accent/20 transition-colors border-b border-line/30 last:border-0 ${form.studentId === a.id ? 'bg-accent/10 text-accent' : 'text-white'}`}
                          >
                            {a.name}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </Field>
              <Field label="Plano Vinculado (Opcional)">
                <Select value={form.planId} onChange={set('planId')}>
                  <option value="">Avulso / Nenhum</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name} - {brl(p.price)}</option>)}
                </Select>
              </Field>
            </>
          ) : (
            <Field label="Descrição da Despesa">
              <Input value={form.description} onChange={set('description')} required placeholder="Ex: Conta de Luz, Manutenção..." />
            </Field>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Field label="Valor">
              <Input type="number" step="0.01" min="0" value={form.amount} onChange={set('amount')} required />
            </Field>
            <Field label={form.type === 'entrada' ? 'Vencimento Inicial' : 'Data da Despesa'}>
              <Input type="date" value={form.dueDate} onChange={set('dueDate')} required />
            </Field>
          </div>
          {form.type === 'entrada' && (
            <Field label="Gerar Parcelas / Meses (Recorrência)">
              <Select value={form.installments} onChange={set('installments')} disabled={!!editing}>
                <option value="1">1 (Cobrança Única)</option>
                <option value="2">2 meses</option>
                <option value="3">3 meses</option>
                <option value="6">6 meses</option>
                <option value="12">12 meses (Anual)</option>
              </Select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Status">
              <Select value={form.status} onChange={set('status')}>
                <option value="pendente">Pendente</option>
                <option value="pago">Pago</option>
                {form.type === 'entrada' && <option value="atrasado">Atrasado / Inadimplente</option>}
              </Select>
            </Field>
            <Field label="Método">
              <Select value={form.method} onChange={set('method')}>
                <option value="">Nenhum</option>
                <option value="Pix">Pix</option>
                <option value="Cartão">Cartão</option>
                <option value="Dinheiro">Dinheiro</option>
                <option value="Boleto">Boleto</option>
              </Select>
            </Field>
          </div>
          <Button type="submit" className="w-full">Salvar Lançamento</Button>
        </form>
      </Modal>

      {/* RELATÓRIO IMPRIMÍVEL / PREVIEW MODAL */}
      <Modal open={reportModal} onClose={() => setReportModal(false)} title="Relatório Financeiro" wide>
        <div className="bg-white text-black p-8 rounded-lg shadow-inner max-h-[60vh] overflow-auto text-sm">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end border-b-2 border-black pb-4 mb-6">
            <div className="flex items-center gap-4">
              <img src="/logo.png" alt="CT Spartan Logo" className="w-20 object-contain brightness-0" />
              <div>
                <h2 className="font-black text-xl uppercase tracking-tight">CT Spartan</h2>
                <p className="text-gray-600 text-xs">Relatório Gerencial de Fluxo de Caixa</p>
              </div>
            </div>
            <div className="text-left md:text-right mt-4 md:mt-0">
              <h2 className="text-xl font-black uppercase tracking-tight">Financeiro</h2>
              <p className="text-xs font-bold uppercase text-gray-800">{periodLabel}</p>
              <p className="text-xs text-gray-500 mt-0.5">Filtro: {filterLabels[filter]} · Data: {new Date().toLocaleDateString('pt-BR')}</p>
            </div>
          </div>

          <div className="flex gap-8 mb-8 flex-wrap">
            <div><p className="text-xs text-gray-500 uppercase">Entradas (Pagas)</p><p className="text-lg font-bold text-green-600">{brl(totalEntradas)}</p></div>
            <div><p className="text-xs text-gray-500 uppercase">Saídas (Pagas)</p><p className="text-lg font-bold text-red-600">{brl(totalSaidas)}</p></div>
            <div><p className="text-xs text-gray-500 uppercase">Saldo Líquido</p><p className="text-lg font-bold">{brl(saldoLiquido)}</p></div>
            <div><p className="text-xs text-gray-500 uppercase">Atrasados</p><p className="text-lg font-bold text-red-600">{brl(totalInadimplente)}</p></div>
          </div>

          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b-2 border-black">
                <th className="py-2 font-bold uppercase text-xs">Tipo</th>
                <th className="py-2 font-bold uppercase text-xs">Referência</th>
                <th className="py-2 font-bold uppercase text-xs">Valor</th>
                <th className="py-2 font-bold uppercase text-xs">Vencimento</th>
                <th className="py-2 font-bold uppercase text-xs">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.map((p) => (
                <tr key={p.id} className="border-b border-gray-300">
                  <td className="py-2">{p.type === 'saida' ? 'Saída' : 'Entrada'}</td>
                  <td className="py-2">{p.type === 'saida' ? p.description : p.studentId?.name}</td>
                  <td className="py-2">{brl(p.amount)}</td>
                  <td className="py-2">{fmtDate(p.dueDate)}</td>
                  <td className="py-2 uppercase font-bold text-[10px]">{getEffectiveStatus(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end gap-3 mt-6">
          <Button variant="ghost" onClick={() => setReportModal(false)}>Fechar</Button>
          <Button onClick={() => { setReportModal(false); setTimeout(() => window.print(), 300); }}>
            <Printer size={16} className="inline mr-2" />
            Imprimir
          </Button>
        </div>
      </Modal>

      {/* CONTEÚDO EXCLUSIVO PARA IMPRESSÃO */}
      <div className="hidden print:block fixed inset-0 z-[9999] bg-white text-black p-10 text-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end border-b-2 border-black pb-4 mb-6">
          <div className="flex items-center gap-4">
            <img src="/logo.png" alt="CT Spartan Logo" className="w-24 object-contain brightness-0" />
            <div>
              <h1 className="font-black text-2xl uppercase tracking-tight">CT Spartan</h1>
              <p className="text-gray-600 text-sm mt-1">Relatório Gerencial Financeiro</p>
            </div>
          </div>
          <div className="text-right">
            <h2 className="text-2xl font-black uppercase tracking-tight">Relatório Financeiro</h2>
            <p className="font-bold uppercase text-sm mt-1">{periodLabel} · {filterLabels[filter]}</p>
            <p className="text-xs text-gray-500 mt-1">Gerado em: {new Date().toLocaleDateString('pt-BR')}</p>
          </div>
        </div>

        <div className="flex gap-12 mb-8 border-b border-gray-300 pb-8">
          <div><p className="text-xs text-gray-500 uppercase tracking-wider">Entradas (Pagas)</p><p className="text-xl font-bold text-green-600">{brl(totalEntradas)}</p></div>
          <div><p className="text-xs text-gray-500 uppercase tracking-wider">Saídas (Pagas)</p><p className="text-xl font-bold text-red-600">{brl(totalSaidas)}</p></div>
          <div><p className="text-xs text-gray-500 uppercase tracking-wider">Saldo Líquido</p><p className="text-xl font-bold">{brl(saldoLiquido)}</p></div>
          <div><p className="text-xs text-gray-500 uppercase tracking-wider">Inadimplentes</p><p className="text-xl font-bold text-red-600">{brl(totalInadimplente)}</p></div>
        </div>

        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b-2 border-black bg-gray-100">
              <th className="py-2 px-2 font-bold uppercase text-xs">Tipo</th>
              <th className="py-2 px-2 font-bold uppercase text-xs">Referência</th>
              <th className="py-2 px-2 font-bold uppercase text-xs">Valor</th>
              <th className="py-2 px-2 font-bold uppercase text-xs">Vencimento</th>
              <th className="py-2 px-2 font-bold uppercase text-xs">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredPayments.map((p) => (
              <tr key={p.id} className="border-b border-gray-300">
                <td className="py-2 px-2">{p.type === 'saida' ? 'Saída' : 'Entrada'}</td>
                <td className="py-2 px-2 font-semibold">{p.type === 'saida' ? p.description : p.studentId?.name}</td>
                <td className="py-2 px-2">{brl(p.amount)}</td>
                <td className="py-2 px-2">{fmtDate(p.dueDate)}</td>
                <td className="py-2 px-2 uppercase font-bold text-[10px]">{getEffectiveStatus(p)}</td>
              </tr>
            ))}
            {filteredPayments.length === 0 && (
              <tr><td colSpan="5" className="py-4 text-center text-gray-500">Nenhum registro para exibir neste relatório.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
