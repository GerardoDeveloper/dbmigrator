//! Punto de entrada del shell del spike 012.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    dbm_spike_shell_lib::run();
}
