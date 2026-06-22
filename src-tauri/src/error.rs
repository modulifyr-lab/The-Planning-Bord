use thiserror::Error;

/// Application-wide error type.
/// Replaces the previous `Result<T, String>` pattern with structured,
/// typed errors that carry context and can be formatted for users or logs.
#[derive(Error, Debug, Clone)]
pub enum AppError {
    #[error("Database error: {0}")]
    Database(String),

    #[error("Connection failed: {0}")]
    Connection(String),

    #[error("Authentication failed: {0}")]
    Auth(String),

    #[error("Authorization denied: {0}")]
    Forbidden(String),

    #[error("Validation failed: {0}")]
    Validation(String),

    #[error("Not found: {0}")]
    NotFound(String),

    #[error("Conflict: {0}")]
    Conflict(String),

    #[error("Security error: {0}")]
    Security(String),

    #[error("Configuration error: {0}")]
    Config(String),

    #[error("External service error: {0}")]
    External(String),

    #[error("Serialization error: {0}")]
    Serialization(String),

    #[error("IO error: {0}")]
    Io(String),

    #[error("Unknown error: {0}")]
    Unknown(String),
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::Serialization(e.to_string())
    }
}

impl From<String> for AppError {
    fn from(s: String) -> Self {
        AppError::Unknown(s)
    }
}

impl From<&str> for AppError {
    fn from(s: &str) -> Self {
        AppError::Unknown(s.to_string())
    }
}

/// Helper to map `tokio_postgres::Error` into `AppError::Database`.
#[allow(dead_code)]
pub fn db_err(e: tokio_postgres::Error) -> AppError {
    AppError::Database(e.to_string())
}

/// Helper to map `deadpool_postgres::PoolError` into `AppError::Connection`.
#[allow(dead_code)]
pub fn pool_err(e: deadpool_postgres::PoolError) -> AppError {
    AppError::Connection(e.to_string())
}

/// Result type alias using AppError.
pub type AppResult<T> = Result<T, AppError>;
