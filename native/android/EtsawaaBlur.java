package com.etsawaa.mail;

import android.graphics.Bitmap;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.segmentation.Segmentation;
import com.google.mlkit.vision.segmentation.SegmentationMask;
import com.google.mlkit.vision.segmentation.Segmenter;
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions;
import io.livekit.reactnative.webrtc.videoEffects.ProcessorProvider;
import io.livekit.reactnative.webrtc.videoEffects.VideoFrameProcessor;
import java.nio.ByteBuffer;
import java.nio.FloatBuffer;
import livekit.org.webrtc.JavaI420Buffer;
import livekit.org.webrtc.SurfaceTextureHelper;
import livekit.org.webrtc.VideoFrame;

/**
 * Background blur for meeting cameras, registered as the "etsawaa-blur" video effect.
 * Works on a frame of at most 640 px, so it stays light. Any failure sends the original frame.
 */
public final class EtsawaaBlur implements VideoFrameProcessor {
  private static final int MAX_SIDE = 640;
  private final Segmenter segmenter = Segmentation.getClient(
      new SelfieSegmenterOptions.Builder().setDetectorMode(SelfieSegmenterOptions.STREAM_MODE).build());

  public static void register() {
    ProcessorProvider.addProcessor("etsawaa-blur", EtsawaaBlur::new);
  }

  @Override
  public VideoFrame process(VideoFrame frame, SurfaceTextureHelper textureHelper) {
    try {
      VideoFrame.Buffer source = frame.getBuffer();
      int w = source.getWidth(), h = source.getHeight();
      float scale = Math.min(1f, (float) MAX_SIDE / Math.max(w, h));
      int sw = Math.max(2, ((int) (w * scale)) & ~1), sh = Math.max(2, ((int) (h * scale)) & ~1);
      VideoFrame.Buffer scaled = source.cropAndScale(0, 0, w, h, sw, sh);
      VideoFrame.I420Buffer in = scaled.toI420();
      scaled.release();
      if (in == null) return null;
      int[] pixels = new int[sw * sh];
      toArgb(in, sw, sh, pixels);
      in.release();

      Bitmap bitmap = Bitmap.createBitmap(pixels, sw, sh, Bitmap.Config.ARGB_8888);
      int rotation = frame.getRotation();
      SegmentationMask mask = Tasks.await(segmenter.process(InputImage.fromBitmap(bitmap, rotation)));
      Bitmap small = Bitmap.createScaledBitmap(bitmap, Math.max(1, sw / 12), Math.max(1, sh / 12), true);
      Bitmap blurBitmap = Bitmap.createScaledBitmap(Bitmap.createScaledBitmap(small, Math.max(1, sw / 6), Math.max(1, sh / 6), true), sw, sh, true);
      int[] blurred = new int[sw * sh];
      blurBitmap.getPixels(blurred, 0, sw, 0, 0, sw, sh);

      ByteBuffer raw = mask.getBuffer();
      raw.rewind();
      FloatBuffer conf = raw.asFloatBuffer();
      int mw = mask.getWidth(), mh = mask.getHeight();
      for (int y = 0; y < sh; y++) {
        for (int x = 0; x < sw; x++) {
          // Map this pixel to the upright image the mask describes (clockwise rotation).
          int ux, uy;
          switch (rotation) {
            case 90: ux = sh - 1 - y; uy = x; break;
            case 180: ux = sw - 1 - x; uy = sh - 1 - y; break;
            case 270: ux = y; uy = sw - 1 - x; break;
            default: ux = x; uy = y;
          }
          int mx = Math.min(mw - 1, ux * mw / (rotation % 180 == 0 ? sw : sh));
          int my = Math.min(mh - 1, uy * mh / (rotation % 180 == 0 ? sh : sw));
          float a = conf.get(my * mw + mx);
          int i = y * sw + x;
          int p = pixels[i], b = blurred[i];
          int r = (int) (((p >> 16) & 255) * a + ((b >> 16) & 255) * (1 - a));
          int g = (int) (((p >> 8) & 255) * a + ((b >> 8) & 255) * (1 - a));
          int bl = (int) ((p & 255) * a + (b & 255) * (1 - a));
          pixels[i] = 0xff000000 | (r << 16) | (g << 8) | bl;
        }
      }
      bitmap.recycle(); small.recycle(); blurBitmap.recycle();
      return new VideoFrame(toI420(pixels, sw, sh), rotation, frame.getTimestampNs());
    } catch (Throwable e) {
      return null;
    }
  }

  private static int clamp(int v) { return v < 0 ? 0 : (v > 255 ? 255 : v); }

  private static void toArgb(VideoFrame.I420Buffer in, int w, int h, int[] out) {
    ByteBuffer yb = in.getDataY(), ub = in.getDataU(), vb = in.getDataV();
    int ys = in.getStrideY(), us = in.getStrideU(), vs = in.getStrideV();
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int Y = (yb.get(y * ys + x) & 255) - 16;
        int U = (ub.get((y >> 1) * us + (x >> 1)) & 255) - 128;
        int V = (vb.get((y >> 1) * vs + (x >> 1)) & 255) - 128;
        int c = 298 * Y;
        int r = clamp((c + 409 * V + 128) >> 8);
        int g = clamp((c - 100 * U - 208 * V + 128) >> 8);
        int b = clamp((c + 516 * U + 128) >> 8);
        out[y * w + x] = 0xff000000 | (r << 16) | (g << 8) | b;
      }
    }
  }

  private static JavaI420Buffer toI420(int[] argb, int w, int h) {
    JavaI420Buffer out = JavaI420Buffer.allocate(w, h);
    ByteBuffer yb = out.getDataY(), ub = out.getDataU(), vb = out.getDataV();
    int ys = out.getStrideY(), us = out.getStrideU(), vs = out.getStrideV();
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int p = argb[y * w + x];
        int r = (p >> 16) & 255, g = (p >> 8) & 255, b = p & 255;
        yb.put(y * ys + x, (byte) clamp(((66 * r + 129 * g + 25 * b + 128) >> 8) + 16));
        if ((y & 1) == 0 && (x & 1) == 0) {
          ub.put((y >> 1) * us + (x >> 1), (byte) clamp(((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128));
          vb.put((y >> 1) * vs + (x >> 1), (byte) clamp(((112 * r - 94 * g - 18 * b + 128) >> 8) + 128));
        }
      }
    }
    return out;
  }
}
