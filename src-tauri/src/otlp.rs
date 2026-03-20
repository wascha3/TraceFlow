use axum::{
    extract::State,
    http::StatusCode,
    routing::post,
    Json, Router,
};
use serde_json::Value;
use std::sync::Arc;
use tauri::AppHandle;
use tauri::Emitter;
use tower_http::cors::{Any, CorsLayer};

async fn receive_traces(
    State(app): State<Arc<AppHandle>>,
    Json(body): Json<Value>,
) -> StatusCode {
    app.emit("otlp-traces", body).ok();
    StatusCode::OK
}

async fn receive_metrics(Json(_body): Json<Value>) -> StatusCode {
    StatusCode::OK
}

async fn receive_logs(
    State(app): State<Arc<AppHandle>>,
    Json(body): Json<Value>,
) -> StatusCode {
    app.emit("otlp-logs", body).ok();
    StatusCode::OK
}

pub async fn start_otlp_receiver(app: AppHandle) {
    let app = Arc::new(app);

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let router = Router::new()
        .route("/v1/traces", post(receive_traces))
        .route("/v1/metrics", post(receive_metrics))
        .route("/v1/logs", post(receive_logs))
        .layer(cors)
        .with_state(app);

    let listener = match tokio::net::TcpListener::bind("0.0.0.0:4319").await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("[TraceFlow] Failed to start OTLP receiver on port 4319: {}", e);
            return;
        }
    };

    println!("[TraceFlow] OTLP receiver listening on http://0.0.0.0:4319");
    axum::serve(listener, router).await.ok();
}
