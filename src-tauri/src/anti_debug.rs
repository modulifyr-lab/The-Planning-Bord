use std::process::Command;

/// Detect if a debugger is attached. Returns true if debugging is detected.
/// This is a basic implementation; for production, combine multiple techniques.
pub fn is_debugger_attached() -> bool {
    #[cfg(target_os = "windows")]
    {
        is_debugger_windows()
    }
    #[cfg(target_os = "macos")]
    {
        is_debugger_macos()
    }
    #[cfg(target_os = "linux")]
    {
        is_debugger_linux()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        false
    }
}

#[cfg(target_os = "windows")]
fn is_debugger_windows() -> bool {
    // Method 1: Check if a debugger process is running
    let debuggers = ["x64dbg.exe", "x32dbg.exe", "ollydbg.exe", "windbg.exe", "devenv.exe"];
    if let Ok(output) = Command::new("tasklist").output() {
        if let Ok(text) = String::from_utf8(output.stdout) {
            let lower = text.to_lowercase();
            for dbg in &debuggers {
                if lower.contains(dbg) {
                    return true;
                }
            }
        }
    }

    // Method 2: Check if process is being debugged via NtQueryInformationProcess
    // We use a simple heuristic: check if the parent process is a debugger
    if let Ok(output) = Command::new("powershell")
        .args([
            "-NoProfile",
            "-Command",
            "Add-Type -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern bool IsDebuggerPresent();' -Name Kernel32 -Namespace Win32; [Win32.Kernel32]::IsDebuggerPresent()"
        ])
        .output()
    {
        if let Ok(text) = String::from_utf8(output.stdout) {
            if text.trim() == "True" {
                return true;
            }
        }
    }

    false
}

#[cfg(target_os = "macos")]
fn is_debugger_macos() -> bool {
    // Check if PT_DENY_ATTACH is set or if we can trace ourselves
    unsafe {
        let mut info: libc::c_int = 0;
        let mut len = std::mem::size_of::<libc::c_int>() as libc::size_t;
        let mib = [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_PID, libc::getpid()];
        let ret = libc::sysctl(
            mib.as_ptr(),
            mib.len() as u32,
            &mut info as *mut _ as *mut libc::c_void,
            &mut len,
            std::ptr::null_mut(),
            0,
        );
        if ret != 0 {
            return false;
        }
        // Check P_TRACED flag (0x800)
        let kinfo_proc = info as u32;
        (kinfo_proc & 0x800) != 0
    }
}

#[cfg(target_os = "linux")]
fn is_debugger_linux() -> bool {
    // Check /proc/self/status for TracerPid
    if let Ok(content) = std::fs::read_to_string("/proc/self/status") {
        for line in content.lines() {
            if line.starts_with("TracerPid:") {
                let pid = line.split_whitespace().nth(1).unwrap_or("0");
                if pid != "0" {
                    return true;
                }
            }
        }
    }
    // Try ptrace(PT_TRACEME) - if it fails, we're being traced
    unsafe {
        if libc::ptrace(libc::PTRACE_TRACEME, 0, std::ptr::null_mut::<libc::c_void>(), 0) < 0 {
            return true;
        }
    }
    false
}

/// Detect common reverse engineering tools by process name.
pub fn detect_reverse_engineering_tools() -> bool {
    let suspicious = [
        "x64dbg", "x32dbg", "ollydbg", "ida", "ida64", "ghidra",
        "radare2", "r2", "cheatengine", "cheat engine", "dnspy",
        "ilspy", "dotpeek", "de4dot", "reflector",
    ];

    #[cfg(target_os = "windows")]
    {
        if let Ok(output) = Command::new("tasklist").output() {
            if let Ok(text) = String::from_utf8(output.stdout) {
                let lower = text.to_lowercase();
                for tool in &suspicious {
                    if lower.contains(tool) {
                        tracing::warn!("Detected reverse engineering tool: {}", tool);
                        return true;
                    }
                }
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(output) = Command::new("ps").args(["aux"]).output() {
            if let Ok(text) = String::from_utf8(output.stdout) {
                let lower = text.to_lowercase();
                for tool in &suspicious {
                    if lower.contains(tool) {
                        tracing::warn!("Detected reverse engineering tool: {}", tool);
                        return true;
                    }
                }
            }
        }
    }

    false
}

/// Run all anti-debugging checks. If any detect tampering, return true.
pub fn detect_tampering() -> bool {
    if is_debugger_attached() {
        tracing::warn!("Debugger detected");
        return true;
    }
    if detect_reverse_engineering_tools() {
        tracing::warn!("Reverse engineering tools detected");
        return true;
    }
    false
}

/// If tampering is detected, take action. In release mode, exit immediately.
/// In debug mode, just log a warning.
pub fn enforce_anti_debug() {
    if detect_tampering() {
        if !cfg!(debug_assertions) {
            tracing::error!("Anti-debugging: tampering detected in release build. Exiting.");
            std::process::exit(1);
        } else {
            tracing::warn!("Anti-debugging: tampering detected in debug build. Continuing for development.");
        }
    }
}
