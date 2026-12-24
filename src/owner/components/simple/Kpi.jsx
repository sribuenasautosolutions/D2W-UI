/** One headline number: what it is, the number, and one line that explains it. */
export default function Kpi({ icon: Icon, tone, label, value, note }) {
    return (
        <article className={`kpi kpi--${tone}`}>
            <header><span>{label}</span><i className={`tint tint--${tone}`} aria-hidden="true"><Icon size={18} /></i></header>
            <strong>{value}</strong>
            <p>{note}</p>
        </article>
    );
}
