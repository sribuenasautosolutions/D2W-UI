import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./styles/tokens.css";
import "./styles/cleanPrint.css";
import "./styles/tailwind.css";
import { Toaster } from "react-hot-toast";     

import App from "./App";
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
                            color: "#000",
                            borderRadius: "10px",
                            padding: "10px 14px",
                            boxShadow:
                                "0 8px 24px rgba(15, 23, 42, 0.12)",
                            maxWidth: "380px",
                        },
                        success: {
                            iconTheme: { primary: "#16a34a", secondary: "#fff" },
                            style: {
                                background: "#f0fdf4",
                                border: "1px solid #bbf7d0",
                            },
                        },
                        error: {
                            iconTheme: { primary: "#dc2626", secondary: "#fff" },
                            style: {
                                background: "#fef2f2",
                                border: "1px solid #fecaca",
                            },
                        },
                    }}
                />
                </BrowserRouter>
            </CartProvider>
        </AuthProvider>
    </React.StrictMode>
);
