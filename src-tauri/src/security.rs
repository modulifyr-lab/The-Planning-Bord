use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use hmac::Hmac;
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use rand::RngCore;
use sha2::{Digest, Sha256};
use std::collections::HashMap;

type HmacSha256 = Hmac<Sha256>;

static ENCRYPTION_KEY: Lazy<Mutex<Option<[u8; 32]>>> = Lazy::new(|| Mutex::new(None));
static INTEGRITY_CHECKSUMS: Lazy<Mutex<HashMap<String, Vec<u8>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, Clone)]
pub struct SecurityConfig {
    pub developer_key: String,
    pub release_mode: bool,
}

static SECURITY_CONFIG: Lazy<Mutex<Option<SecurityConfig>>> = Lazy::new(|| Mutex::new(None));

pub fn initialize_security(developer_key: &str, release_mode: bool) -> Result<(), String> {
    let mut config = SECURITY_CONFIG.lock();
    *config = Some(SecurityConfig {
        developer_key: developer_key.to_string(),
        release_mode,
    });

    if release_mode {
        derive_encryption_key(developer_key)?;
    }

    Ok(())
}

fn derive_encryption_key(developer_key: &str) -> Result<(), String> {
    let mut key = [0u8; 32];
    let key_input = format!("THE_PLANNING_BORD_SEGURE_V1_{}", developer_key);

    let mut hasher = Sha256::new();
    hasher.update(key_input.as_bytes());
    let result = hasher.finalize();

    key.copy_from_slice(&result);

    let mut encryption = ENCRYPTION_KEY.lock();
    *encryption = Some(key);

    Ok(())
}

pub fn encrypt_data(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let encryption = ENCRYPTION_KEY.lock();
    let key = encryption.as_ref().ok_or("Security not initialized")?;

    let cipher =
        Aes256Gcm::new_from_slice(key).map_err(|e| format!("Failed to create cipher: {}", e))?;

    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|e| format!("Encryption failed: {}", e))?;

    let mut result = nonce_bytes.to_vec();
    result.extend(ciphertext);
    Ok(result)
}

pub fn decrypt_data(encrypted: &[u8]) -> Result<Vec<u8>, String> {
    if encrypted.len() < 12 {
        return Err("Invalid encrypted data".to_string());
    }

    let encryption = ENCRYPTION_KEY.lock();
    let key = encryption.as_ref().ok_or("Security not initialized")?;

    let cipher =
        Aes256Gcm::new_from_slice(key).map_err(|e| format!("Failed to create cipher: {}", e))?;

    let nonce = Nonce::from_slice(&encrypted[..12]);
    let ciphertext = &encrypted[12..];

    let plaintext = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|e| format!("Decryption failed: {}", e))?;

    Ok(plaintext)
}

pub fn encrypt_string(plaintext: &str) -> Result<String, String> {
    let encrypted = encrypt_data(plaintext.as_bytes())?;
    Ok(BASE64.encode(&encrypted))
}

pub fn decrypt_string(encrypted: &str) -> Result<String, String> {
    let encrypted_bytes = BASE64
        .decode(encrypted)
        .map_err(|e| format!("Invalid base64: {}", e))?;

    let decrypted = decrypt_data(&encrypted_bytes)?;
    String::from_utf8(decrypted).map_err(|e| format!("Invalid UTF-8: {}", e))
}

pub fn compute_integrity_hash(data: &[u8], key: &str) -> Vec<u8> {
    use hmac::Mac;
    let mut mac =
        <HmacSha256 as Mac>::new_from_slice(key.as_bytes()).expect("HMAC can take key of any size");
    mac.update(data);
    mac.finalize().into_bytes().to_vec()
}

pub fn register_integrity_check(name: &str, data: &[u8], developer_key: &str) {
    let hash = compute_integrity_hash(data, developer_key);
    let mut checksums = INTEGRITY_CHECKSUMS.lock();
    checksums.insert(name.to_string(), hash);
}

pub fn verify_integrity(name: &str, data: &[u8], developer_key: &str) -> bool {
    let checksums = INTEGRITY_CHECKSUMS.lock();
    if let Some(stored_hash) = checksums.get(name) {
        let computed_hash = compute_integrity_hash(data, developer_key);
        computed_hash == *stored_hash
    } else {
        false
    }
}

pub fn obfuscate_string(value: &str, seed: u32) -> String {
    let mut result = String::with_capacity(value.len() * 2);
    let key_seed = (seed as u64).wrapping_mul(0x5DEECE66D).wrapping_add(0xB);

    for (i, byte) in value.bytes().enumerate() {
        let key_byte = ((key_seed.wrapping_add(i as u64)) % 256) as u8;
        let obfuscated = byte.wrapping_add(key_byte);
        result.push_str(&format!("{:02x}", obfuscated));
    }

    result
}

pub fn deobfuscate_string(obfuscated: &str, seed: u32) -> Result<String, String> {
    if obfuscated.len() % 2 != 0 {
        return Err("Invalid obfuscated string".to_string());
    }

    let mut result = Vec::with_capacity(obfuscated.len() / 2);
    let key_seed = (seed as u64).wrapping_mul(0x5DEECE66D).wrapping_add(0xB);

    for (i, chunk) in obfuscated.as_bytes().chunks(2).enumerate() {
        let hex_str = std::str::from_utf8(chunk).map_err(|_| "Invalid hex")?;
        let byte = u8::from_str_radix(hex_str, 16).map_err(|_| "Invalid hex")?;
        let key_byte = ((key_seed.wrapping_add(i as u64)) % 256) as u8;
        result.push(byte.wrapping_sub(key_byte));
    }

    String::from_utf8(result).map_err(|e| format!("Invalid UTF-8: {}", e))
}

pub fn secure_compare(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }

    let mut result = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        result |= x ^ y;
    }

    result == 0
}

pub fn is_release_mode() -> bool {
    let config = SECURITY_CONFIG.lock();
    config.as_ref().map(|c| c.release_mode).unwrap_or(false)
}

pub fn verify_developer_key(key: &str) -> bool {
    let config = SECURITY_CONFIG.lock();
    config
        .as_ref()
        .map(|c| secure_compare(c.developer_key.as_bytes(), key.as_bytes()))
        .unwrap_or(false)
}

pub fn generate_secure_token(length: usize) -> String {
    let mut bytes = vec![0u8; length];
    rand::thread_rng().fill_bytes(&mut bytes);
    BASE64.encode(&bytes)
}

pub fn hash_password(password: &str, salt: &[u8]) -> Result<String, String> {
    use argon2::{
        password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
        Argon2,
    };

    let salt_string = BASE64.encode(salt);
    let salt =
        SaltString::encode_b64(salt_string.as_bytes()).map_err(|e| format!("Salt error: {}", e))?;

    let argon2 = Argon2::default();
    let password_hash = argon2
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| format!("Hash error: {}", e))?
        .to_string();

    Ok(password_hash)
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    use argon2::{Argon2, PasswordHash, PasswordVerifier};

    let parsed_hash = PasswordHash::new(hash).ok();
    if let Some(h) = parsed_hash {
        Argon2::default()
            .verify_password(password.as_bytes(), &h)
            .is_ok()
    } else {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encryption_roundtrip() {
        initialize_security("dev_key_123", true).unwrap();
        let original = "Hello, World!";
        let encrypted = encrypt_string(original).unwrap();
        let decrypted = decrypt_string(&encrypted).unwrap();
        assert_eq!(original, decrypted);
    }

    #[test]
    fn test_obfuscation_roundtrip() {
        let original = "sensitive_data";
        let seed = 42;
        let obfuscated = obfuscate_string(original, seed);
        let deobfuscated = deobfuscate_string(&obfuscated, seed).unwrap();
        assert_eq!(original, deobfuscated);
    }
}
