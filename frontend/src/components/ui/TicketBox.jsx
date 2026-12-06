/** Highlighted ticket ID, used on the confirmation and "already registered" panels. */
export default function TicketBox({ ticketId }) {
  return (
    <div className="ticket-box">
      <div className="ticket-box-label">Ticket ID</div>
      <div className="ticket-box-id">{ticketId}</div>
    </div>
  );
}
