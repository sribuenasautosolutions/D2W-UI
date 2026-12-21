import { Component } from "react";
import { useLocation } from "react-router-dom";
import { isChunkLoadError, reloadOnceForStaleChunks } from "../utils/chunkReload";

/*
 * Catches render errors and failed lazy-chunk loads so one broken page no longer unmounts the
 * whole app into a blank screen. It changes nothing about authentication or permissions: it only
 * decides what to show after something below it has already thrown. Navigating to another path
 * clears the error.
 */
const boxStyle = {
    maxWidth: 520,
    margin: "64px auto",
    padding: "24px",
    border: "1px solid var(--c-border)",
    borderRadius: 12,
    background: "var(--c-surface)",
    color: "var(--c-text)",
    fontSize: 14,
    lineHeight: "20px",
};

const buttonStyle = {
    height: 36,
    padding: "0 16px",
    marginRight: 8,
    border: "1px solid var(--c-border-strong)",
    borderRadius: 8,
    background: "var(--c-surface)",
    color: "var(--c-text)",
    font: "inherit",
    cursor: "pointer",
};

class ErrorBoundaryCore extends Component {
    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        if (isChunkLoadError(error) && reloadOnceForStaleChunks()) {
            return;
        }
        console.error("Page failed to render:", error, info?.componentStack);
    }

    componentDidUpdate(prevProps) {
        if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
            this.setState({ error: null });
        }
    }

    render() {
        const { error } = this.state;
        if (!error) {
            return this.props.children;
        }
        const chunkError = isChunkLoadError(error);
        return (
            <div role="alert" style={boxStyle}>
                <div style={{ fontSize: 16, fontWeight: 500, marginBottom: 8 }}>
                    {chunkError ? "This page could not be loaded" : "Something went wrong on this page"}
                </div>
                <p style={{ margin: "0 0 16px", color: "var(--c-text-soft)" }}>
                    {chunkError
                        ? "A newer version of the app may have been released, or the connection dropped. Reload to continue."
                        : "Try again, or reload if the problem continues."}
                </p>
                {!chunkError && (
                    <button type="button" style={buttonStyle} onClick={() => this.setState({ error: null })}>
                        Try again
                    </button>
                )}
                <button type="button" style={buttonStyle} onClick={() => window.location.reload()}>
                    Reload
                </button>
            </div>
        );
    }
}

/** Error boundary that resets when the route path changes. Must render inside the router. */
export default function AppErrorBoundary({ children }) {
    const { pathname } = useLocation();
    return <ErrorBoundaryCore resetKey={pathname}>{children}</ErrorBoundaryCore>;
}
