use crate::security;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

/// Verify the integrity of critical application files.
/// In release mode, if any file has been tampered with, exit immediately.
/// In debug mode, log a warning but continue.
///
/// Call this at startup AFTER security::initialize_security has been called.
pub fn verify_code_integrity() {
    // The executable path — this is the primary target for tampering
    let exe_path = std::env::current_exe().unwrap_or_default();
    if !exe_path.exists() {
        tracing::warn!("Could not determine executable path for integrity check");
        return;
    }

    // Compute hash of the current executable
    if let Ok(bytes) = fs::read(&exe_path) {
        let mut hasher = Sha256::new();
        hasher.update(&bytes);
        let current_hash = hasher.finalize();
        let current_hash_hex: String = current_hash.iter().map(|b| format!("{:02x}", b)).collect();

        // Check for a stored hash file (created at build/packaging time)
        let hash_file = exe_path.with_extension("sha256");
        if hash_file.exists() {
            if let Ok(stored_hash) = fs::read_to_string(&hash_file) {
                let stored_hash = stored_hash.trim();
                if stored_hash != current_hash_hex {
                    tracing::error!("Code integrity check FAILED: executable hash mismatch. Tampering detected!");
                    tracing::error!("  Stored: {}", stored_hash);
                    tracing::error!("  Actual: {}", current_hash_hex);
                    if !cfg!(debug_assertions) {
                        eprintln!("FATAL: Code integrity check failed. The application may have been tampered with. Exiting.");
                        std::process::exit(1);
                    }
                } else {
                    tracing::info!("Code integrity check passed");
                }
            } else {
                tracing::warn!("Could not read stored hash file");
            }
        } else {
            // No stored hash — write the current hash for next time
            // This only happens on first run after install
            let _ = fs::write(&hash_file, &current_hash_hex);
            tracing::info!("Created initial integrity hash: {}", current_hash_hex);
        }
    }

    // Also check critical DLL/library files near the executable
    let exe_dir = exe_path.parent().unwrap_or(Path::new("."));
    check_critical_files(exe_dir);
}

fn check_critical_files(dir: &Path) {
    // List of critical files that should not be modified
    let critical_extensions = [".dll", ".so", ".dylib"];
    
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Some(ext) = path.extension() {
                let ext = ext.to_string_lossy().to_lowercase();
                if critical_extensions.iter().any(|&e| ext == e.trim_start_matches('.')) {
                    let hash_file = path.with_extension(format!("{}.", ext) + "sha256");
                    if let Ok(bytes) = fs::read(&path) {
                        let mut hasher = Sha256::new();
                        hasher.update(&bytes);
                        let current_hash: String = hasher.finalize().iter().map(|b| format!("{:02x}", b)).collect();
                        
                        if hash_file.exists() {
                            if let Ok(stored) = fs::read_to_string(&hash_file) {
                                if stored.trim() != current_hash {
                                    tracing::error!("Critical library tampered: {:?}", path);
                                    if !cfg!(debug_assertions) {
                                        eprintln!("FATAL: Critical library tampered: {:?}", path);
                                        std::process::exit(1);
                                    }
                                }
                            }
                        } else {
                            let _ = fs::write(&hash_file, &current_hash);
                        }
                    }
                }
            }
        }
    }
}

/// Generate a SHA256 hash of a file and save it to a .sha256 file.
/// Call this from your build/packaging script.
pub fn generate_file_hash(file_path: &Path) -> Result<String, String> {
    let bytes = fs::read(file_path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let hash: String = hasher.finalize().iter().map(|b| format!("{:02x}", b)).collect();
    
    let hash_file = file_path.with_extension("sha256");
    fs::write(&hash_file, &hash).map_err(|e| e.to_string())?;
    
    Ok(hash)
}
