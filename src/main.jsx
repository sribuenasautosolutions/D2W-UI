import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./styles/tokens.css";
import "./styles/cleanPrint.css";
import "./styles/tailwind.css";
import { Toaster } from "react-hot-toast";     

import App from "./App";
import "./styles/simple.css";
import "./styles/pages.css";
import AppErrorBoundary from "./components/AppErrorBoundary";
import { reloadOnceForStaleChunks } from "./utils/chunkReload";

import { AuthProvider } from "./auth/AuthContext";
import { CartProvider } from "./pos/context/CartContext";

// Vite fires this when a lazy chunk or its preload fails (typically after a redeploy replaced the
// chunk file names). Reload once to pick up the current build instead of leaving a blank page.
window.addEventListener("vite:preloadError", (event) => {
    if (reloadOnceForStaleChunks()) {
        event.preventDefault();
    }
});

ReactDOM.createRoot(
    document.getElementById("root")
).render(
    <React.StrictMode>
        <AuthProvider>
            <CartProvider>
                <BrowserRouter>
                    <AppErrorBoundary>
                        <App />
                    </AppErrorBoundary>

                {/* ← ADD THIS BLOCK (once, at the end) */}
                <Toaster
                    position="top-right"
                    containerStyle={{ zIndex: "var(--z-toast)" }}
                    toastOptions={{
                        duration: 3500,
                        style: {
                            fontFamily:
                                "Inter, ui-sans-serif, system-ui, sans-serif",
                            fontWeight: 700,
                            fontSize: "13px",
                            color: "var(--c-text)",
                            borderRadius: "10px",
                            padding: "10px 14px",
                            boxShadow:
                                "var(--shadow-dialog)",
                            maxWidth: "380px",
                        },
                        success: {
                            iconTheme: { primary: "var(--c-success-text)", secondary: "var(--c-surface)" },
                            style: {
                                background: "var(--c-success-bg)",
                                border: "1px solid var(--c-success-border)",
                            },
                        },
                        error: {
                            iconTheme: { primary: "var(--c-danger-strong)", secondary: "var(--c-surface)" },
                            style: {
                                background: "var(--c-danger-bg)",
                                border: "1px solid var(--c-danger-border)",
                            },
                        },
                    }}
                />
                </BrowserRouter>
            </CartProvider>
        </AuthProvider>
    </React.StrictMode>
);
