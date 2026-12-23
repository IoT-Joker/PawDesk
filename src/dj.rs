//! Local-only output metering for DjMotion. No microphone, audio files or network.
//! WASAPI owns each packet. Only five scalar powers and filter state survive it.
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tauri::Emitter;
use windows::core::{Result, GUID};
use windows::Win32::{
    Foundation::{E_FAIL, E_INVALIDARG},
    Media::Audio::*,
    System::Com::*,
};

/// Called on a dedicated thread only while the user has selected DJ mode.
pub fn run(app: tauri::AppHandle, active: impl Fn() -> bool) {
    if !active() {
        return;
    }
    // SAFETY: this dedicated thread owns its COM objects. Only successful
    // initialization (including S_FALSE) is balanced by CoUninitialize.
    if unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_err() {
        if active() {
            let _ = app.emit_to("main", "dj-audio", Levels::default().event("unsupported"));
        }
        return;
    }
    let mut notified = false;
    while active() {
        if session(&app, &active).is_ok() {
            notified = false;
            continue;
        }
        if active() && !notified {
            let _ = app.emit_to("main", "dj-audio", Levels::default().event("unsupported"));
            notified = true;
        }
        // A device may be unplugged or in exclusive use. Check cancellation
        // during the retry interval as well as during normal capture.
        for _ in 0..100 {
            if !active() {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }
    // SAFETY: session dropped every COM object on this thread before returning.
    unsafe { CoUninitialize() };
}

fn device_id(device: &IMMDevice) -> Result<Vec<u16>> {
    // SAFETY: GetId returns a NUL-terminated, task-allocated wide string.
    // Copy just the endpoint identifier, then release the original exactly once.
    unsafe {
        let id = device.GetId()?;
        if id.is_null() {
            return Err(E_FAIL.into());
        }
        let copy = id.as_wide().to_vec();
        CoTaskMemFree(Some(id.0.cast()));
        Ok(copy)
    }
}

fn session(app: &tauri::AppHandle, active: &impl Fn() -> bool) -> Result<()> {
    // SAFETY: COM is initialized on this thread. Select only the render
    // endpoint. All returned interfaces remain local to this session.
    let (devices, device, client) = unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
        (devices, device, client)
    };
    let id = device_id(&device)?;
    let format = initialize(&client)?;
    if !active() {
        return Ok(());
    }
    // SAFETY: the initialized shared loopback client supplies the capture
    // service. GetBufferSize is a count of frames, not bytes.
    let (capture, capacity) = unsafe {
        let capture: IAudioCaptureClient = client.GetService()?;
        let capacity = client.GetBufferSize()?;
        client.Start()?;
        (capture, capacity)
    };
    let mut meter = Meter::new(format.rate);
    let start = Instant::now();
    let mut check = start;
    let mut emit = start;
    let result = (|| -> Result<()> {
        while active() {
            // SAFETY: capture is live and used from its creating thread.
            while active() && unsafe { capture.GetNextPacketSize()? } != 0 {
                let mut ptr = std::ptr::null_mut();
                let (mut frames, mut flags) = (0, 0);
                // SAFETY: outputs are valid for this synchronous call. Do not
                // read a silent packet, and never retain ptr past ReleaseBuffer.
                unsafe { capture.GetBuffer(&mut ptr, &mut frames, &mut flags, None, None)? };
                if frames == 0 {
                    break;
                }
                let silent = flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0;
                let valid = frames <= capacity && (silent || !ptr.is_null());
                if valid && !silent && active() {
                    // SAFETY: capacity bounds the packet, stride is validated
                    // against the endpoint's actual interleaved mix format.
                    // Read as bytes, so neither alignment nor type punning is required.
                    let data =
                        unsafe { std::slice::from_raw_parts(ptr, frames as usize * format.stride) };
                    for row in data.chunks_exact(format.stride) {
                        let l = format.sample(row);
                        let r = if format.stride > format.width {
                            format.sample(&row[format.width..])
                        } else {
                            l
                        };
                        meter.add(l, r);
                    }
                }
                // SAFETY: each nonempty GetBuffer has one same-thread release.
                unsafe { capture.ReleaseBuffer(frames)? };
                if !valid {
                    return Err(E_FAIL.into());
                }
            }
            if !active() {
                break;
            }
            let now = Instant::now();
            if now.duration_since(emit) >= Duration::from_millis(32) {
                let levels = meter.finish(now.duration_since(start).as_secs_f64());
                let _ = app.emit_to("main", "dj-audio", levels.event("running"));
                emit = now;
            }
            if now.duration_since(check) >= Duration::from_secs(1) {
                // SAFETY: same thread and same initialized COM enumerator.
                let current = unsafe { devices.GetDefaultAudioEndpoint(eRender, eMultimedia)? };
                if device_id(&current)? != id {
                    break; // Re-open the new default device.
                }
                check = now;
            }
            std::thread::sleep(Duration::from_millis(8));
        }
        Ok(())
    })();
    // SAFETY: Start succeeded. Stop on both cancellation and endpoint errors.
    let _ = unsafe { client.Stop() };
    result
}

struct Format {
    rate: u32,
    stride: usize,
    width: usize,
    float: bool,
}

fn initialize(client: &IAudioClient) -> Result<Format> {
    // SAFETY: GetMixFormat provides a task-allocated WAVEFORMATEX with
    // cbSize extension bytes. The client copies the format during Initialize.
    unsafe {
        let raw = client.GetMixFormat()?;
        if raw.is_null() {
            return Err(E_FAIL.into());
        }
        let f = raw.read_unaligned();
        let tag = if f.wFormatTag == 0xfffe && f.cbSize >= 22 {
            let sub = raw
                .cast::<WAVEFORMATEXTENSIBLE>()
                .read_unaligned()
                .SubFormat;
            if sub == GUID::from_u128(0x00000003_0000_0010_8000_00aa00389b71) {
                3
            } else if sub == GUID::from_u128(0x00000001_0000_0010_8000_00aa00389b71) {
                1
            } else {
                0
            }
        } else {
            f.wFormatTag
        };
        let fmt = Format {
            rate: f.nSamplesPerSec,
            stride: f.nBlockAlign as usize,
            width: (f.wBitsPerSample / 8) as usize,
            float: tag == 3,
        };
        let valid = matches!((tag, f.wBitsPerSample), (3, 32) | (1, 16 | 24 | 32))
            && (1..=32).contains(&{ f.nChannels })
            && fmt.stride == f.nChannels as usize * fmt.width
            && (8000..=384000).contains(&fmt.rate);
        let result = if valid {
            client.Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK,
                1_000_000,
                0,
                raw,
                None,
            )
        } else {
            Err(E_INVALIDARG.into())
        };
        CoTaskMemFree(Some(raw.cast()));
        result.map(|_| fmt)
    }
}

impl Format {
    fn sample(&self, b: &[u8]) -> f64 {
        if self.float {
            let x = f32::from_le_bytes([b[0], b[1], b[2], b[3]]);
            return if x.is_finite() {
                f64::from(x.clamp(-1.0, 1.0))
            } else {
                0.0
            };
        }
        let mut word = [0; 4];
        word[4 - self.width..].copy_from_slice(&b[..self.width]);
        f64::from(i32::from_le_bytes(word)) / 2147483648.0
    }
}

#[derive(Default)]
struct Levels {
    power: [f64; 5], // L, R, bass, mid, high
    beat: bool,
    bpm: f64,
}

impl Levels {
    fn event(&self, status: &str) -> Value {
        let [l, r, bass, mid, high] = self.power;
        let energy = ((l * l + r * r) * 0.5).sqrt();
        json!({
            "status": status, "playing": energy > 0.01, "energy": energy,
            "bass": bass, "mid": mid, "high": high, "vuLeft": l, "vuRight": r,
            "beat": self.beat, "bpm": self.bpm
        })
    }
}

struct Meter {
    alpha: [f64; 2],
    filters: [[f64; 2]; 2],
    sums: [f64; 5],
    count: usize,
    floor: f64,
    previous: f64,
    last_beat: Option<f64>,
    bpm: f64,
}

impl Meter {
    fn new(rate: u32) -> Self {
        let alpha =
            [180.0, 3200.0].map(|hz| 1.0 - (-std::f64::consts::TAU * hz / f64::from(rate)).exp());
        Self {
            alpha,
            filters: [[0.0; 2]; 2],
            sums: [0.0; 5],
            count: 0,
            floor: 0.0,
            previous: 0.0,
            last_beat: None,
            bpm: 0.0,
        }
    }

    fn add(&mut self, left: f64, right: f64) {
        for (i, x) in [left, right].into_iter().enumerate() {
            self.sums[i] += x * x;
            let [low, wide] = &mut self.filters[i];
            *low += self.alpha[0] * (x - *low);
            *wide += self.alpha[1] * (x - *wide);
            for (j, band) in [*low, *wide - *low, x - *wide].into_iter().enumerate() {
                self.sums[j + 2] += 0.5 * band * band;
            }
        }
        self.count += 1;
    }

    fn finish(&mut self, seconds: f64) -> Levels {
        if self.count == 0 {
            self.filters = [[0.0; 2]; 2];
        }
        let n = self.count.max(1) as f64;
        let rms = self.sums.map(|sum| (sum / n).sqrt());
        self.sums = [0.0; 5];
        self.count = 0;
        let onset = rms[2] + 0.25 * rms[3];
        let interval = self.last_beat.map(|t| seconds - t);
        let beat = onset > 0.004
            && onset > self.floor * 1.35
            && onset > self.previous * 1.12
            && interval.is_none_or(|dt| dt > 0.25);
        self.floor += 0.09 * (onset - self.floor);
        self.previous = onset;
        if interval.is_some_and(|dt| dt > 2.0) {
            self.bpm = 0.0;
        }
        if beat {
            if let Some(dt) = interval.filter(|dt| (0.3..=1.2).contains(dt)) {
                self.bpm = if self.bpm == 0.0 {
                    60.0 / dt
                } else {
                    self.bpm * 0.8 + 12.0 / dt
                };
            }
            self.last_beat = Some(seconds);
        }
        Levels {
            power: rms.map(|x| (x * 5.0).min(1.0)),
            beat,
            bpm: self.bpm,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_and_invalid_float_are_neutral() {
        let fmt = Format {
            rate: 48000,
            stride: 8,
            width: 4,
            float: true,
        };
        assert_eq!(fmt.sample(&f32::NAN.to_le_bytes()), 0.0);
        let event = Meter::new(48000).finish(0.0).event("running");
        assert_eq!(event["playing"], false);
        assert_eq!(event["beat"], false);
        assert_eq!(event["energy"], 0.0);
        assert_eq!(
            Levels::default().event("unsupported")["status"],
            "unsupported"
        );
    }

    #[test]
    fn pcm_sign_and_channel_isolation() {
        for width in [2, 3, 4] {
            let fmt = Format {
                rate: 48000,
                stride: width,
                width,
                float: false,
            };
            let bytes = [0, 0, 0, 128];
            assert_eq!(fmt.sample(&bytes[4 - width..]), -1.0);
        }
        let mut meter = Meter::new(48000);
        meter.add(0.5, 0.0);
        let event = meter.finish(0.0).event("running");
        assert_eq!(event["vuLeft"], 1.0);
        assert_eq!(event["vuRight"], 0.0);
        assert_eq!(event["playing"], true);
    }

    #[test]
    fn beat_spacing_and_timeout_use_aggregate_power_only() {
        let mut meter = Meter::new(48000);
        let mut onset = |time| {
            meter.sums = [0.01, 0.01, 0.01, 0.0, 0.0];
            meter.count = 1;
            let result = meter.finish(time);
            meter.finish(time + 0.03);
            result
        };
        assert!(onset(0.0).beat);
        assert!(!onset(0.1).beat);
        assert_eq!(onset(0.5).bpm, 120.0);
        assert_eq!(meter.finish(3.0).bpm, 0.0);
    }
}
