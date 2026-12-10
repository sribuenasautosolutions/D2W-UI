import Avatar from "../../../components/ui/Avatar";
import Button from "../../../components/ui/Button";
import StatusBadge from "../platformAdmins/StatusBadge";

const TONES = ["violet", "green", "blue", "amber"];

function Meter({ label, kind, value, used, max }) {
    const limit = value?.[max];
    const percent = limit ? Math.min(100, Math.round((value[used] / limit) * 100)) : 0;
    return (
        <div>
            <span className="org-ticket__line">
                <span>{label}</span>
                <strong>{value === undefined ? "…" : value === null ? "—" : `${value[used]} / ${limit ?? "Not set"}`}</strong>
            </span>
            <span className={`org-meter org-meter--${kind}`} aria-hidden="true">
                <span style={{ width: `${percent}%` }} />
            </span>
        </div>
    );
}

/** Organization cards in a grid that fits as many per row as the screen allows. */
export default function OrganizationCards({ organizations, stats, adminOf, activeOf, onOpen }) {
    return (
        <ul className="org-tiles" aria-label="Organizations">
            {organizations.map((o) => (
                // The whole card opens the drawer; the Manage button is the keyboard control.
                <li key={o.id} className="org-ticket" onClick={() => onOpen(o.id)}>
                    <div className="org-ticket__head">
                        <Avatar name={o.name} className={`org-tone-${TONES[Number(o.id) % TONES.length]}`} />
                        <div className="ui-row__grow">
                            <h2 title={o.name}>{o.name}</h2>
                            <p>{adminOf(o)}</p>
                        </div>
                        {activeOf(o) === false && <StatusBadge status="INACTIVE" />}
                    </div>
                    <Meter label="Stores" kind="stores" value={stats[o.id]} used="usedStores" max="maxStores" />
                    <Meter label="Members" kind="members" value={stats[o.id]} used="usedMembers" max="maxMembers" />
                    <Button
                        small
                        variant="secondary"
                        aria-label={`Manage ${o.name}`}
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpen(o.id);
                        }}
                    >
                        Manage
                    </Button>
                </li>
            ))}
        </ul>
    );
}
