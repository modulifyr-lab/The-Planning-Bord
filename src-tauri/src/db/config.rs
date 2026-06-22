use crate::secure_storage::SecureStorage;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub enum DbType {
    Local,
    Embedded,
    Cloud,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DbConfig {
    pub db_type: DbType,
    pub connection_string: String,
}

impl DbConfig {
    pub fn load(app_dir: &PathBuf) -> Option<Self> {
        let config_path = app_dir.join("db_config_v2.enc");
        SecureStorage::read_json(&config_path)
    }

    pub fn save(&self, app_dir: &PathBuf) -> Result<(), String> {
        let config_path = app_dir.join("db_config_v2.enc");
        SecureStorage::write_json(&config_path, self)
    }

    /// Migration helper: load from old plaintext format and migrate to encrypted.
    pub fn migrate_from_plaintext(app_dir: &PathBuf) -> Option<Self> {
        let old_path = app_dir.join("db_config_v2.json");
        if old_path.exists() {
            if let Ok(content) = std::fs::read_to_string(&old_path) {
                if let Ok(config) = serde_json::from_str::<Self>(&content) {
                    let _ = config.save(app_dir);
                    let _ = std::fs::remove_file(&old_path);
                    tracing::info!("Migrated db_config from plaintext to encrypted storage");
                    return Some(config);
                }
            }
        }
        None
    }
}
