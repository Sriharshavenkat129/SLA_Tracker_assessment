import { useEffect, useState } from 'react';
import { getClient } from './graphqlClient';

interface AuthUser { token: string; name: string; role: string; }
interface Comment { id: string; content: string; createdAt: string; author: { name: string }; }
interface TicketFull {
  id: string; title: string; description: string; priority: string; status: string;
  reporter: { name: string }; assignee: { id: string; name: string } | null;
  comments: Comment[];
}

export default function TicketDetail({ ticketId, auth, onClose, onUpdated }: {
  ticketId: string; auth: AuthUser; onClose: () => void; onUpdated: () => void;
}) {
  const [ticket, setTicket] = useState<TicketFull | null>(null);
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);
  const [newComment, setNewComment] = useState('');
  const [error, setError] = useState('');
  const client = getClient(auth.token);
  const isAgent = auth.role === 'AGENT';

  async function loadTicket() {
    setError('');
    try {
      const query = `
        query Ticket($id: ID!) {
          ticket(id: $id) {
            id title description priority status
            reporter { name }
            assignee { id name }
            comments { id content createdAt author { name } }
          }
          users(role: AGENT) { id name }
        }
      `;
      const data: any = await client.request(query, { id: ticketId });
      setTicket(data.ticket);
      setAgents(data.users);
    } catch (err: any) {
      setError(err?.response?.errors?.[0]?.message || 'Failed to load ticket');
    }
  }

  useEffect(() => { loadTicket(); }, [ticketId]);

  async function runMutation(mutation: string, variables: any) {
    setError('');
    try {
      await client.request(mutation, variables);
      await loadTicket();
      onUpdated();
    } catch (err: any) {
      setError(err?.response?.errors?.[0]?.message || 'Action failed');
    }
  }

  function handleAssign(assigneeId: string) {
    runMutation(
      `mutation Assign($ticketId: ID!, $assigneeId: ID!) { assignTicket(ticketId: $ticketId, assigneeId: $assigneeId) { id } }`,
      { ticketId, assigneeId }
    );
  }

  function handleStatusChange(status: string) {
    runMutation(
      `mutation ChangeStatus($ticketId: ID!, $status: TicketStatus!) { changeTicketStatus(ticketId: $ticketId, status: $status) { id } }`,
      { ticketId, status }
    );
  }

  function handleResolve() {
    runMutation(
      `mutation Resolve($ticketId: ID!) { resolveTicket(ticketId: $ticketId) { id } }`,
      { ticketId }
    );
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    await runMutation(
      `mutation AddComment($ticketId: ID!, $content: String!) { addComment(ticketId: $ticketId, content: $content) { id } }`,
      { ticketId, content: newComment }
    );
    setNewComment('');
  }

  if (!ticket) return null;

  return (
    <div style={{ border: '2px solid #333', padding: 20, marginTop: 20 }}>
      <button onClick={onClose} style={{ float: 'right' }}>Close</button>
      <h3>{ticket.title}</h3>
      <p>{ticket.description}</p>
      <p>Priority: {ticket.priority} | Status: {ticket.status} | Reporter: {ticket.reporter.name}</p>
      <p>Assignee: {ticket.assignee?.name || 'Unassigned'}</p>

      {error && <p style={{ color: 'red' }}>{error}</p>}

      {isAgent && (
        <div style={{ marginBottom: 15, padding: 10, background: '#f5f5f5' }}>
          <strong>Agent actions:</strong>
          <div style={{ marginTop: 5 }}>
            <select onChange={e => e.target.value && handleAssign(e.target.value)} defaultValue="">
              <option value="" disabled>Assign to...</option>
              {agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select onChange={e => e.target.value && handleStatusChange(e.target.value)} defaultValue="" style={{ marginLeft: 10 }}>
              <option value="" disabled>Change status...</option>
              <option value="OPEN">OPEN</option><option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option><option value="CLOSED">CLOSED</option>
            </select>
            <button onClick={handleResolve} style={{ marginLeft: 10 }}>Resolve</button>
          </div>
        </div>
      )}

      <h4>Comments</h4>
      {ticket.comments.map(c => (
        <div key={c.id} style={{ borderBottom: '1px solid #eee', padding: '5px 0' }}>
          <strong>{c.author.name}:</strong> {c.content}
        </div>
      ))}

      <form onSubmit={handleAddComment} style={{ marginTop: 10 }}>
        <input value={newComment} onChange={e => setNewComment(e.target.value)} placeholder="Add a comment" style={{ width: '70%' }} required />
        <button type="submit">Post</button>
      </form>
    </div>
  );
}