/** "2 of 3 stores" with a bar. Shows only the number while the company has no limit. */
export default function Meter({ used = 0, max, label }) {
    const full = max != null && used >= max;
    return (
        <span className={`s-meter${full ? " is-full" : ""}`}>
            <span><b>{used}</b>{max != null && ` of ${max}`}{label && ` ${label}`}</span>
            {max != null && <i aria-hidden="true"><i style={{ width: `${max ? Math.min(100, (used / max) * 100) : 100}%` }} /></i>}
        </span>
    );
}
