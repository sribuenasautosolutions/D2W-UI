import GlobalSidebar from "../../components/GlobalSidebar";
import AppErrorBoundary from "../../components/AppErrorBoundary";
import OpenStoreDialog from "../../components/OpenStoreDialog";
import OwnerStoreBar from "../../components/OwnerStoreBar";
import TopBar from "../../components/TopBar";
import { Suspense } from "react";
import { PageSkeleton } from "../../components/ui/StateViews";
import "./DashboardLayout.css";

function DashboardLayout({ children }) {
    return (
        <div className="dashboard-layout-root">
            <GlobalSidebar />
            <div className="dashboard-content-wrap">
                <div className="top-row">
                    <OwnerStoreBar />
                    <TopBar />
                </div>
                <main className="dashboard-main">
                    {/* A page that throws shows a recoverable message here; the sidebar stays usable. */}
                    <AppErrorBoundary>
                        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
                    </AppErrorBoundary>
                </main>
            </div>
            <OpenStoreDialog />
        </div>
    );
}

export default DashboardLayout;
