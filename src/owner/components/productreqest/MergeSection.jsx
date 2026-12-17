import "./styles/vehicle-management.css";
import "./styles/product-approval.css";
import { GitMerge } from "lucide-react";

function MergeSection() {

    return (

        <div className="vm-panel">
            <div className="vm-empty">
                <div className="vm-empty-icon"><GitMerge size={24} aria-hidden="true" /></div>
                <div className="vm-empty-title">Merge With Existing Product</div>
                <div>This workflow step is coming soon.</div>
            </div>
        </div>

    );

}

export default MergeSection;
