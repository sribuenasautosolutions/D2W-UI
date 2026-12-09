import { useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";

export default function StoreWiseReportPage() {

    const navigate = useNavigate();

    // Backend-authorized stores the session can reach, loaded once by AuthContext. The page used to
    // call GET /stores and map over its paged response object, which threw "stores.map is not a
    // function" on every successful load.
    const { accessibleStores: stores } = useAuth();

    return (

        <div style={{ padding: "30px" }}>

            <h1>
                Store Wise Report
            </h1>

            <br />

            <div
                style={{
                    display: "grid",
                    gridTemplateColumns:
                        "repeat(auto-fill,minmax(250px,1fr))",
                    gap: "20px"
                }}
            >

                {stores.map((store) => (

                    <div
                        key={store.id}
                        style={{
                            background: "#fff",
                            borderRadius: "12px",
                            padding: "20px",
                            boxShadow:
                                "0 2px 10px rgba(0,0,0,0.08)"
                        }}
                    >

                        <h3>
                            {store.storeName}
                        </h3>

                        <p>
                            Store Code:
                            {store.storeCode}
                        </p>

                        <button
                            disabled
                            title="Coming Soon"
                            onClick={() => {}}
                            style={{ opacity: 0.6, cursor: "not-allowed" }}
                        >
                            View Reports (Coming Soon)
                        </button>

                    </div>

                ))}

            </div>

        </div>
    );
}