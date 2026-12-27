package com.etsawaa.calls

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * The app plays its ringtone and vibration itself. A notification's own sound depends on the settings of its channel
 * and can be silent without the app knowing. This follows the phone's ring volume and its silent mode.
 */
object CallRinger {
  /** Who asked for the ring: one of them stopping late must not silence the other. */
  const val SERVICE = "service"
  const val APP = "app"
  private const val MAX_MS = 50_000L

  private val main = Handler(Looper.getMainLooper())
  private val timeUp = Runnable { silence() }
  private var owner: String? = null
  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var focus: Pair<AudioManager, AudioFocusRequest>? = null
  private var tone: MediaPlayer? = null

  private val ringing: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()

  private fun onMain(work: () -> Unit) { if (Looper.myLooper() == Looper.getMainLooper()) work() else main.post(work) }

  fun start(context: Context, by: String) = onMain {
    silence()
    owner = by
    main.postDelayed(timeUp, MAX_MS)
    val app = context.applicationContext
    val audio = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (audio.ringerMode == AudioManager.RINGER_MODE_SILENT) return@onMain
    runCatching { vibrate(app) }
    // Vibration only: the phone is on vibrate, or the person is talking in another call.
    if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL || audio.mode == AudioManager.MODE_IN_CALL || audio.mode == AudioManager.MODE_IN_COMMUNICATION) return@onMain
    quietOthers(audio)
    player = newPlayer(ringing, true) { source(it, app, R.raw.etsawaa_ringtone) }
      // Our file could not be played: the phone's own ringtone is better than silence.
      ?: RingtoneManager.getActualDefaultRingtoneUri(app, RingtoneManager.TYPE_RINGTONE)?.let { own: Uri -> newPlayer(ringing, true) { it.setDataSource(app, own) } }
  }

  fun stop(by: String) = onMain { if (owner == by) silence() }

  private fun silence() {
    main.removeCallbacks(timeUp)
    owner = null
    close(player)
    player = null
    runCatching { vibrator?.cancel() }
    vibrator = null
    focus?.let { (audio, request) -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) runCatching { audio.abandonAudioFocusRequest(request) } }
    focus = null
  }

  /** The caller's line tones. They go where the voice of the call goes: earpiece, loudspeaker or headset. */
  fun startTone(context: Context, name: String, loop: Boolean) = onMain {
    close(tone)
    val app = context.applicationContext
    val line = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    tone = newPlayer(line, loop) { source(it, app, if (name == "busy") R.raw.etsawaa_busy else R.raw.etsawaa_ringback) }
  }

  fun stopTone() = onMain {
    close(tone)
    tone = null
  }

  private fun source(to: MediaPlayer, context: Context, res: Int) {
    context.resources.openRawResourceFd(res).use { to.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
  }

  private fun newPlayer(attributes: AudioAttributes, loop: Boolean, load: (MediaPlayer) -> Unit): MediaPlayer? {
    val made = MediaPlayer()
    return runCatching {
      made.setAudioAttributes(attributes)
      load(made)
      made.isLooping = loop
      made.prepare()
      made.start()
      made
    }.getOrElse {
      close(made)
      null
    }
  }

  private fun close(old: MediaPlayer?) {
    if (old == null) return
    runCatching { old.stop() }
    runCatching { old.release() }
  }

  /** Music stops while the phone rings, as for a normal call. */
  private fun quietOthers(audio: AudioManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(ringing).build()
    runCatching { audio.requestAudioFocus(request) }
    focus = audio to request
  }

  private fun vibrate(context: Context) {
    val motor = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }
    if (!motor.hasVibrator()) return
    vibrator = motor
    val pattern = longArrayOf(0, 800, 600)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      motor.vibrate(VibrationEffect.createWaveform(pattern, 0), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_RINGTONE))
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      @Suppress("DEPRECATION")
      motor.vibrate(VibrationEffect.createWaveform(pattern, 0), ringing)
    } else {
      @Suppress("DEPRECATION")
      motor.vibrate(pattern, 0, ringing)
    }
  }
}
