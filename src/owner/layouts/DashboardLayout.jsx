import GlobalSidebar from "../../components/GlobalSidebar";
import AppErrorBoundary from "../../components/AppErrorBoundary";
import TopBar from "../../components/TopBar";
import { Suspense } from "react";
import { PageSkeleton } from "../../components/ui/StateViews";
import "./DashboardLayout.css";

function DashboardLayout({ children }) {
    return (
        <div className="dashboard-layout-root">
            <GlobalSidebar />
            <div className="dashboard-content-wrap">
                <TopBar />
                <main className="dashboard-main">
                    {/* A page that throws shows a recoverable message here; the sidebar stays usable. */}
                    <AppErrorBoundary>
                        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
                    </AppErrorBoundary>
                </main>
            </div>
        </div>
    );
}

export default DashboardLayout;
