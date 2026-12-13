// Background blur for meeting cameras. Copied into the WebRTC pod by scripts/patch-webrtc.js,
// registered as the "etsawaa-blur" video effect. Any failure sends the original frame unchanged.
#import <Foundation/Foundation.h>
#import <CoreImage/CoreImage.h>
#import <CoreVideo/CoreVideo.h>
#import <Vision/Vision.h>
#import <LiveKitWebRTC/RTCVideoFrame.h>
#import <LiveKitWebRTC/RTCCVPixelBuffer.h>
#import "LKRNProcessorProvider.h"

API_AVAILABLE(ios(15.0))
@interface LKRNEtsawaaBlur : NSObject <LKRNVideoFrameProcessorDelegate>
@end

@implementation LKRNEtsawaaBlur {
  CIContext *_context;
  VNGeneratePersonSegmentationRequest *_request;
  VNSequenceRequestHandler *_handler;
  CVPixelBufferPoolRef _pool;
  size_t _poolWidth, _poolHeight;
  OSType _poolFormat;
}

+ (void)load {
  if (@available(iOS 15.0, *)) {
    [LKRNProcessorProvider addProcessor:[LKRNEtsawaaBlur new] forName:@"etsawaa-blur"];
  }
}

- (instancetype)init {
  if ((self = [super init])) {
    _context = [CIContext contextWithOptions:@{kCIContextWorkingColorSpace : [NSNull null]}];
    _request = [VNGeneratePersonSegmentationRequest new];
    _request.qualityLevel = VNGeneratePersonSegmentationRequestQualityLevelBalanced;
    _request.outputPixelFormat = kCVPixelFormatType_OneComponent8;
    _handler = [VNSequenceRequestHandler new];
  }
  return self;
}

- (void)dealloc {
  if (_pool) CVPixelBufferPoolRelease(_pool);
}

- (CVPixelBufferRef)newBufferLike:(CVPixelBufferRef)source {
  size_t width = CVPixelBufferGetWidth(source), height = CVPixelBufferGetHeight(source);
  OSType format = CVPixelBufferGetPixelFormatType(source);
  if (!_pool || width != _poolWidth || height != _poolHeight || format != _poolFormat) {
    if (_pool) CVPixelBufferPoolRelease(_pool);
    _pool = NULL;
    NSDictionary *attributes = @{
      (id)kCVPixelBufferPixelFormatTypeKey : @(format),
      (id)kCVPixelBufferWidthKey : @(width),
      (id)kCVPixelBufferHeightKey : @(height),
      (id)kCVPixelBufferIOSurfacePropertiesKey : @{},
    };
    if (CVPixelBufferPoolCreate(kCFAllocatorDefault, NULL, (__bridge CFDictionaryRef)attributes, &_pool) != kCVReturnSuccess) return NULL;
    _poolWidth = width; _poolHeight = height; _poolFormat = format;
  }
  CVPixelBufferRef out = NULL;
  if (CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, _pool, &out) != kCVReturnSuccess) return NULL;
  return out;
}

- (LKRTCVideoFrame *)capturer:(LKRTCVideoCapturer *)capturer didCaptureVideoFrame:(LKRTCVideoFrame *)frame {
  @try {
    if (![frame.buffer isKindOfClass:[LKRTCCVPixelBuffer class]]) return frame;
    CVPixelBufferRef source = ((LKRTCCVPixelBuffer *)frame.buffer).pixelBuffer;
    NSError *error = nil;
    if (![_handler performRequests:@[ _request ] onCVPixelBuffer:source error:&error] || error) return frame;
    VNPixelBufferObservation *result = _request.results.firstObject;
    if (!result) return frame;

    CIImage *image = [CIImage imageWithCVPixelBuffer:source];
    CIImage *mask = [CIImage imageWithCVPixelBuffer:result.pixelBuffer];
    CGRect extent = image.extent;
    mask = [mask imageByApplyingTransform:CGAffineTransformMakeScale(extent.size.width / mask.extent.size.width,
                                                                     extent.size.height / mask.extent.size.height)];
    CIImage *blurred = [[[image imageByClampingToExtent] imageByApplyingGaussianBlurWithSigma:14] imageByCroppingToRect:extent];
    CIFilter *blend = [CIFilter filterWithName:@"CIBlendWithMask"];
    [blend setValue:image forKey:kCIInputImageKey];
    [blend setValue:blurred forKey:kCIInputBackgroundImageKey];
    [blend setValue:mask forKey:kCIInputMaskImageKey];
    CIImage *output = blend.outputImage;
    if (!output) return frame;

    CVPixelBufferRef target = [self newBufferLike:source];
    if (!target) return frame;
    [_context render:output toCVPixelBuffer:target];
    LKRTCCVPixelBuffer *buffer = [[LKRTCCVPixelBuffer alloc] initWithPixelBuffer:target];
    CVPixelBufferRelease(target);
    return [[LKRTCVideoFrame alloc] initWithBuffer:buffer rotation:frame.rotation timeStampNs:frame.timeStampNs];
  } @catch (NSException *exception) {
    return frame;
  }
}

@end
