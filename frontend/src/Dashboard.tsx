import { useEffect, useState } from 'react';
import { getClient } from './graphqlClient';
import TicketDetail from './TicketDetail';

interface AuthUser { token: string; name: string; role: string; }
interface Ticket {
    id: string; title: string; description: string; priority: string; status: string;
    reporter: { name: string }; assignee: { name: string } | null;
    sla: {
        firstResponseState: string; resolutionState: string;
        firstResponseRemainingMinutes: number; resolutionRemainingMinutes: number;
    };
}

const SLA_COLORS: Record<string, string> = { ON_TRACK: 'green', AT_RISK: 'orange', BREACHED: 'red' };

export default function Dashboard({ auth, onLogout }: { auth: AuthUser; onLogout: () => void }) {
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [statusFilter, setStatusFilter] = useState('');
    const [priorityFilter, setPriorityFilter] = useState('');
    const [newTitle, setNewTitle] = useState('');
    const [newDesc, setNewDesc] = useState('');
    const [newPriority, setNewPriority] = useState('MEDIUM');
    const [error, setError] = useState('');
    const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
    const [sortBy, setSortBy] = useState('CREATED_AT_DESC');

    const client = getClient(auth.token);

    async function loadData() {
        setError('');
        try {
            const query = `
        query Tickets($status: TicketStatus, $priority: Priority, $sortBy: TicketSortField) {
          dashboard { openTickets inProgressTickets atRiskTickets breachedTickets }
          tickets(status: $status, priority: $priority, take: 20, sortBy: $sortBy) {
            nodes {
              id title priority status
              reporter { name }
              assignee { name }
              sla { firstResponseState resolutionState firstResponseRemainingMinutes resolutionRemainingMinutes }
            }
          }
        }
      `;
            const data: any = await client.request(query, {
                status: statusFilter || undefined,
                priority: priorityFilter || undefined,
                sortBy,
            });
            setStats(data.dashboard);
            setTickets(data.tickets.nodes);
        } catch (err: any) {
            setError(err?.response?.errors?.[0]?.message || 'Failed to load');
        }
    }

    useEffect(() => { loadData(); }, [statusFilter, priorityFilter, sortBy]);

    async function handleCreateTicket(e: React.FormEvent) {
        e.preventDefault();
        try {
            const mutation = `
        mutation CreateTicket($title: String!, $description: String!, $priority: Priority!) {
          createTicket(title: $title, description: $description, priority: $priority) { id }
        }
      `;
            await client.request(mutation, { title: newTitle, description: newDesc, priority: newPriority });
            setNewTitle(''); setNewDesc('');
            loadData();
        } catch (err: any) {
            setError(err?.response?.errors?.[0]?.message || 'Failed to create ticket');
        }
    }

    return (
        <div style={{ maxWidth: 900, margin: '40px auto', fontFamily: 'sans-serif' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <h2>Support Tickets ({auth.name} — {auth.role})</h2>
                <button onClick={onLogout}>Logout</button>
            </div>

            {stats && (
                <div style={{ display: 'flex', gap: 20, marginBottom: 20 }}>
                    <div>Open: {stats.openTickets}</div>
                    <div>In Progress: {stats.inProgressTickets}</div>
                    <div style={{ color: 'orange' }}>At Risk: {stats.atRiskTickets}</div>
                    <div style={{ color: 'red' }}>Breached: {stats.breachedTickets}</div>
                </div>
            )}

            <form onSubmit={handleCreateTicket} style={{ marginBottom: 20, border: '1px solid #ccc', padding: 10 }}>
                <input placeholder="Title" value={newTitle} onChange={e => setNewTitle(e.target.value)} required style={{ marginRight: 10 }} />
                <input placeholder="Description" value={newDesc} onChange={e => setNewDesc(e.target.value)} required style={{ marginRight: 10 }} />
                <select value={newPriority} onChange={e => setNewPriority(e.target.value)}>
                    <option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option><option value="URGENT">URGENT</option>
                </select>
                <button type="submit">Create Ticket</button>
            </form>

            <div style={{ marginBottom: 10 }}>
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                    <option value="">All statuses</option>
                    <option value="OPEN">OPEN</option><option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="RESOLVED">RESOLVED</option><option value="CLOSED">CLOSED</option>
                </select>
                <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} style={{ marginLeft: 10 }}>
                    <option value="">All priorities</option>
                    <option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option><option value="URGENT">URGENT</option>
                </select>
                <select value={sortBy} onChange={e => setSortBy(e.target.value)} style={{ marginLeft: 10 }}>
                    <option value="CREATED_AT_DESC">Newest first</option>
                    <option value="CREATED_AT_ASC">Oldest first</option>
                    <option value="PRIORITY_DESC">Priority: high to low</option>
                    <option value="PRIORITY_ASC">Priority: low to high</option>
                </select>
            </div>

            {error && <p style={{ color: 'red' }}>{error}</p>}

            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                    <tr><th>Title</th><th>Priority</th><th>Status</th><th>Assignee</th><th>First Response SLA</th><th>Resolution SLA</th></tr>
                </thead>
                <tbody>
                    {tickets.map(t => (
                        <tr key={t.id} style={{ borderTop: '1px solid #ddd', cursor: 'pointer' }} onClick={() => setSelectedTicketId(t.id)}>
                            <td>{t.title}</td>
                            <td>{t.priority}</td>
                            <td>{t.status}</td>
                            <td>{t.assignee?.name || '—'}</td>
                            <td style={{ color: SLA_COLORS[t.sla.firstResponseState] }}>
                                {t.sla.firstResponseState}
                                {(t.status === 'OPEN' || t.status === 'IN_PROGRESS') && ` (${t.sla.firstResponseRemainingMinutes}m)`}
                            </td>
                            <td style={{ color: SLA_COLORS[t.sla.resolutionState] }}>
                                {t.sla.resolutionState} ({t.sla.resolutionRemainingMinutes}m)
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {selectedTicketId && (
                <TicketDetail
                    ticketId={selectedTicketId}
                    auth={auth}
                    onClose={() => setSelectedTicketId(null)}
                    onUpdated={loadData}
                />
            )}
        </div>
    );
}