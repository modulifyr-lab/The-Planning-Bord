use sha2::{Digest, Sha256};
use std::process::Command;

fn bytes_to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Generate a hardware-bound machine ID that is tied to the physical device.
/// Combines multiple hardware identifiers so changing one won't easily bypass licensing.
pub fn get_hardware_machine_id() -> String {
    let mut hasher = Sha256::new();

    #[cfg(target_os = "windows")]
    {
        // Windows: CPU serial + BIOS serial + Disk serial + MAC address
        if let Ok(output) = Command::new("wmic")
            .args(["cpu", "get", "ProcessorId", "/value"])
            .output()
        {
            hasher.update(output.stdout);
        }
        if let Ok(output) = Command::new("wmic")
            .args(["bios", "get", "SerialNumber", "/value"])
            .output()
        {
            hasher.update(output.stdout);
        }
        if let Ok(output) = Command::new("wmic")
            .args(["diskdrive", "get", "SerialNumber", "/value"])
            .output()
        {
            hasher.update(output.stdout);
        }
        if let Ok(output) = Command::new("wmic")
            .args(["nic", "where", "NetConnectionStatus=2", "get", "MACAddress", "/value"])
            .output()
        {
            hasher.update(output.stdout);
        }
    }

    #[cfg(target_os = "macos")]
    {
        // macOS: Hardware UUID + IOPlatformSerialNumber + MAC address
        if let Ok(output) = Command::new("system_profiler")
            .args(["SPHardwareDataType"])
            .output()
        {
            hasher.update(output.stdout);
        }
        if let Ok(output) = Command::new("ioreg")
            .args(["-l", "-p", "IOUSBPlane"])
            .output()
        {
            hasher.update(output.stdout);
        }
        if let Ok(output) = Command::new("ifconfig")
            .args(["en0"])
            .output()
        {
            hasher.update(output.stdout);
        }
    }

    #[cfg(target_os = "linux")]
    {
        // Linux: /etc/machine-id + CPU info + MAC address
        if let Ok(content) = std::fs::read_to_string("/etc/machine-id") {
            hasher.update(content.as_bytes());
        }
        if let Ok(content) = std::fs::read_to_string("/proc/cpuinfo") {
            hasher.update(content.as_bytes());
        }
        if let Ok(output) = Command::new("cat")
            .arg("/sys/class/net/eth0/address")
            .output()
        {
            hasher.update(output.stdout);
        } else if let Ok(output) = Command::new("cat")
            .arg("/sys/class/net/wlan0/address")
            .output()
        {
            hasher.update(output.stdout);
        }
    }

    // Add hostname as a fallback
    if let Ok(content) = std::fs::read_to_string("/etc/hostname") {
        hasher.update(content.as_bytes());
    }

    let result = hasher.finalize();
    bytes_to_hex(&result)
}

/// For the license system: generate a machine fingerprint that is stable
/// but can tolerate minor hardware changes (e.g., one component swap).
pub fn get_machine_fingerprint() -> String {
    // Use a subset of hardware IDs so the fingerprint is somewhat stable
    let mut hasher = Sha256::new();

    #[cfg(target_os = "windows")]
    {
        if let Ok(output) = Command::new("wmic")
            .args(["cpu", "get", "ProcessorId", "/value"])
            .output()
        {
            hasher.update(output.stdout);
        }
        if let Ok(output) = Command::new("wmic")
            .args(["bios", "get", "SerialNumber", "/value"])
            .output()
        {
            hasher.update(output.stdout);
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(output) = Command::new("system_profiler")
            .args(["SPHardwareDataType"])
            .output()
        {
            hasher.update(output.stdout);
        }
    }

    #[cfg(target_os = "linux")]
    {
        if let Ok(content) = std::fs::read_to_string("/etc/machine-id") {
            hasher.update(content.as_bytes());
        }
    }

    let result = hasher.finalize();
    bytes_to_hex(&result)
}
