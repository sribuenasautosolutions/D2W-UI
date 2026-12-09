import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Loader2, QrCode, WifiOff } from "lucide-react";
import {
    connectWhatsapp,
    disconnectWhatsapp,
    getWhatsappStatus,
} from "../../../services/whatsappService";
import { useAuth } from "../../../auth/AuthContext";
import "./WhatsAppConnect.css";

const REASON_TEXT = {
    LOGGED_OUT_FROM_PHONE: "The phone removed this linked device. Please scan the QR code again.",
    QR_NOT_SCANNED: "The QR code was not scanned in time. Press Connect to get a new one.",
    CANNOT_REACH_WHATSAPP: "The server could not reach WhatsApp. Please try again in a moment.",
    DISCONNECTED_BY_USER: "WhatsApp was disconnected from the POS.",
};

function reasonText(reason) {
    if (!reason) return "";
    if (reason.startsWith("CONNECTION_LOST")) {
        return "The connection was lost (phone may be off or offline). It will retry by itself.";
    }
    return REASON_TEXT[reason] || "";
}

/**
 * Permission gate. It calls only useAuth, so the hook order never changes while permissions reload during
 * a store switch. The panel is keyed by the active store: a switch remounts it with fresh state, and the
 * previous store's polling stops in its cleanup. The store comes from the shared active-store context
 * (the backend-authorized accessible stores), never from a store list.
 */
export default function WhatsAppConnect() {
    const { hasPermission, activeStoreId, permissionsLoading } = useAuth();

    if (permissionsLoading) {
        return (
            <section className="wa-page">
                <div className="wa-card"><div className="wa-state"><Loader2 className="wa-spin" size={22} /> Loading…</div></div>
            </section>
        );
    }
    if (!hasPermission("WHATSAPP.VIEW")) {
        return (
            <section className="wa-page">
                <div className="wc-empty">
                    <div className="wc-alert">
                        Access denied. WHATSAPP.VIEW permission required.
                    </div>
                </div>
            </section>
        );
    }
    if (activeStoreId == null || activeStoreId === "") {
        return (
            <section className="wa-page">
                <div className="wc-empty">
                    <div className="wc-alert">Select a store to see its WhatsApp connection.</div>
                </div>
            </section>
        );
    }
    return <WhatsAppConnectPanel key={String(activeStoreId)} storeId={String(activeStoreId)} />;
}

function WhatsAppConnectPanel({ storeId }) {
    const navigate = useNavigate();
    const location = useLocation();
    const { hasPermission, accessibleStores } = useAuth();

    // Store RBAC F2: viewing the connection status is WHATSAPP.VIEW (backend getStatus); connecting,
    // disconnecting and the device-linking QR code are WHATSAPP.MANAGE (backend connect/disconnect).
    const canManageWhatsApp = hasPermission("WHATSAPP.MANAGE");
    const storeName =
        (accessibleStores || []).find((s) => String(s.id) === storeId)?.storeName || `Store ${storeId}`;

    const [info, setInfo] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const timer = useRef(null);
    const statusRequestSeq = useRef(0);
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const leadsPath = location.pathname.replace(/\/whatsapp\/?$/, "");
    const effectiveStoreId = storeId;

    const refresh = useCallback(async () => {
        if (!effectiveStoreId) return null;
        const seq = ++statusRequestSeq.current;
        try {
            const data = await getWhatsappStatus(effectiveStoreId);
            // a response for a previously selected store must not replace the current one
            if (!mounted.current || seq !== statusRequestSeq.current) return null;
            setInfo(data);
            setError("");
            return data;
        } catch (err) {
            if (!mounted.current || seq !== statusRequestSeq.current) return null;
            setError(err?.response?.data?.message || "Could not read the WhatsApp status.");
            return null;
        } finally {
            if (mounted.current && seq === statusRequestSeq.current) setLoading(false);
        }
    }, [effectiveStoreId]);

    // Poll fast while waiting for a scan, slowly otherwise.
    useEffect(() => {
        if (!effectiveStoreId) {
            setInfo(null);
            setLoading(false);
            return undefined;
        }
        let stopped = false;
        setLoading(true);
        setInfo(null);
        setError("");

        const loop = async () => {
            const data = await refresh();
            if (stopped) return;
            const waiting = data && (data.status === "QR_PENDING" || data.status === "CONNECTING");
            timer.current = setTimeout(loop, waiting ? 3000 : 15000);
        };
        loop();

        return () => {
            stopped = true;
            clearTimeout(timer.current);
        };
    }, [refresh, effectiveStoreId]);

    const handleConnect = async () => {
        setBusy(true);
        setError("");
        try {
            const data = await connectWhatsapp(effectiveStoreId);
            if (mounted.current) setInfo(data);
        } catch (err) {
            if (mounted.current) setError(err?.response?.data?.message || "Could not start WhatsApp.");
        } finally {
            if (mounted.current) setBusy(false);
        }
    };

    const handleDisconnect = async () => {
        const ok = window.confirm(
            "Disconnect this store's WhatsApp from the POS? Messages will stop coming into the POS until you scan the QR code again."
        );
        if (!ok) return;
        setBusy(true);
        setError("");
        try {
            const data = await disconnectWhatsapp(effectiveStoreId);
            if (mounted.current) setInfo(data);
        } catch (err) {
            if (mounted.current) setError(err?.response?.data?.message || "Could not disconnect WhatsApp.");
        } finally {
            if (mounted.current) setBusy(false);
        }
    };

    const status = info?.status || "DISCONNECTED";

    return (
        <section className="wa-page">
            <button type="button" className="wa-back" onClick={() => navigate(leadsPath)}>
                <ArrowLeft size={16} /> Back to Leads
            </button>

            <h1 className="wa-title">WhatsApp connection</h1>
            <p className="wa-sub">
                Link the store's WhatsApp Business number once. After that, customer chats and stage
                messages work from the POS, including on the phone.
            </p>

            <div className="wa-field"><span>Store</span> <strong>{storeName}</strong></div>

            {error && <div className="wa-banner wa-banner--error" role="alert">{error}</div>}

            {info && info.helperOnline === false && (
                <div className="wa-banner wa-banner--error" role="alert">
                    The WhatsApp service on the server is not running, so the status shown may be old.
                    Please contact support.
                </div>
            )}

            <div className="wa-card" aria-live="polite">
                {loading && !info ? (
                    <div className="wa-state"><Loader2 className="wa-spin" size={22} /> Checking WhatsApp…</div>
                ) : (
                    <>
                        {status === "CONNECTED" && (
                            <div className="wa-state wa-state--ok">
                                <CheckCircle2 size={22} />
                                <div>
                                    <strong>Connected</strong>
                                    <div className="wa-muted">
                                        {info?.storeName}
                                        {info?.phoneNumber ? ` · +${info.phoneNumber}` : ""}
                                    </div>
                                </div>
                            </div>
                        )}

                        {status === "QR_PENDING" && !canManageWhatsApp && (
                            <div className="wa-state"><QrCode size={22} /> <strong>Waiting for a manager to link WhatsApp</strong></div>
                        )}

                        {status === "QR_PENDING" && canManageWhatsApp && (
                            <div className="wa-qr-block">
                                <div className="wa-state"><QrCode size={22} /> <strong>Scan this QR code</strong></div>
                                {info?.qrDataUrl ? (
                                    <img className="wa-qr" src={info.qrDataUrl} alt="WhatsApp QR code to scan" />
                                ) : (
                                    <div className="wa-state"><Loader2 className="wa-spin" size={22} /> Getting QR code…</div>
                                )}
                                <ol className="wa-steps">
                                    <li>Open <strong>WhatsApp Business</strong> on the store phone.</li>
                                    <li>Tap <strong>Linked devices</strong>, then <strong>Link a device</strong>.</li>
                                    <li>Point the phone at this QR code.</li>
                                </ol>
                                <p className="wa-muted">The QR code refreshes by itself. Keep this page open.</p>
                            </div>
                        )}

                        {status === "CONNECTING" && (
                            <div className="wa-state"><Loader2 className="wa-spin" size={22} /> Connecting to WhatsApp…</div>
                        )}

                        {status === "DISCONNECTED" && (
                            <div className="wa-state wa-state--off">
                                <WifiOff size={22} />
                                <div>
                                    <strong>Not connected</strong>
                                    {reasonText(info?.disconnectReason) && (
                                        <div className="wa-muted">{reasonText(info.disconnectReason)}</div>
                                    )}
                                </div>
                            </div>
                        )}

                        {canManageWhatsApp && (
                        <div className="wa-actions">
                            {status === "DISCONNECTED" && (
                                <button type="button" className="wa-btn wa-btn--primary" onClick={handleConnect} disabled={busy}>
                                    {busy ? "Starting…" : "Connect WhatsApp"}
                                </button>
                            )}
                            {status !== "DISCONNECTED" && (
                                <button type="button" className="wa-btn wa-btn--danger" onClick={handleDisconnect} disabled={busy}>
                                    {status === "CONNECTED" ? "Disconnect" : "Cancel"}
                                </button>
                            )}
                        </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}
