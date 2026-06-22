use crate::security;
use serde::{de::DeserializeOwned, Serialize};
use std::fs;
use std::path::Path;

/// SecureStorage wraps file I/O with transparent AES-256-GCM encryption.
/// All sensitive JSON config files (db_config, secrets, license) should use this.
pub struct SecureStorage;

impl SecureStorage {
    /// Read and decrypt a JSON file. Returns None if file doesn't exist or decryption fails.
    pub fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
        if !path.exists() {
            tracing::debug!("SecureStorage: file does not exist: {:?}", path);
            return None;
        }

        let encrypted = fs::read_to_string(path).ok()?;
        let decrypted = security::decrypt_string(&encrypted).ok()?;
        serde_json::from_str(&decrypted).ok()
    }

    /// Serialize and encrypt a JSON value, then atomically write to disk.
    pub fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
        let json = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
        let encrypted = security::encrypt_string(&json).map_err(|e| e.to_string())?;

        // Write to a temp file first, then rename for atomicity
        let temp_path = path.with_extension("tmp");
        fs::write(&temp_path, &encrypted).map_err(|e| e.to_string())?;
        fs::rename(&temp_path, path).map_err(|e| e.to_string())?;

        Ok(())
    }

    /// Delete a secure file and its temp backup.
    pub fn delete(path: &Path) -> Result<(), String> {
        let _ = fs::remove_file(path);
        let _ = fs::remove_file(path.with_extension("tmp"));
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::{Deserialize, Serialize};
    use std::path::PathBuf;

    #[derive(Serialize, Deserialize, Debug, PartialEq)]
    struct TestConfig {
        password: String,
        host: String,
    }

    #[test]
    fn test_secure_storage_roundtrip() {
        // Initialize security with a test key
        crate::security::initialize_security("test_key_for_storage_only", true).unwrap();

        let path = PathBuf::from("test_secure_config.json");
        let _ = fs::remove_file(&path);

        let original = TestConfig {
            password: "super_secret_password_123".to_string(),
            host: "localhost:5432".to_string(),
        };

        SecureStorage::write_json(&path, &original).unwrap();
        let loaded: TestConfig = SecureStorage::read_json(&path).unwrap();

        assert_eq!(original, loaded);

        // Verify it's actually encrypted on disk
        let raw = fs::read_to_string(&path).unwrap();
        assert!(!raw.contains("super_secret_password_123"));
        assert!(!raw.contains("localhost:5432"));

        let _ = fs::remove_file(&path);
    }
}
