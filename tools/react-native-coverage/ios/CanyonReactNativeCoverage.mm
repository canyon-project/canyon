#import <CanyonReactNativeCoverageSpec/CanyonReactNativeCoverageSpec.h>
#import <Foundation/Foundation.h>
#import <React/RCTInvalidating.h>
#import <TargetConditionals.h>

#ifndef CANYON_REACT_NATIVE_COVERAGE
#define CANYON_REACT_NATIVE_COVERAGE 0
#endif

#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
#import <dispatch/dispatch.h>
#import <errno.h>
#import <fcntl.h>
#import <netinet/in.h>
#import <sys/socket.h>
#import <unistd.h>
#endif

@interface CanyonReactNativeCoverage : NSObject <NativeCanyonReactNativeCoverageSpec, RCTInvalidating>
@end

#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
static int OpenCoverageListener(void)
{
  int listener = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (listener < 0) {
    return -1;
  }

  struct sockaddr_in address = {};
  address.sin_len = sizeof(address);
  address.sin_family = AF_INET;
  address.sin_port = htons(18687);
  address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

  int reuseAddress = 1;
  if (setsockopt(listener, SOL_SOCKET, SO_REUSEADDR, &reuseAddress, sizeof(reuseAddress)) < 0 ||
      fcntl(listener, F_SETFL, O_NONBLOCK) < 0 ||
      bind(listener, (const struct sockaddr *)&address, sizeof(address)) < 0 || listen(listener, 1) < 0) {
    int errorCode = errno;
    close(listener);
    errno = errorCode;
    return -1;
  }
  return listener;
}
#endif

@implementation CanyonReactNativeCoverage {
#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
  int _listener;
  dispatch_source_t _acceptTimer;
  dispatch_io_t _requestChannel;
  NSString *_requestId;
  RCTPromiseResolveBlock _responseResolve;
  BOOL _requestDelivered;
  BOOL _invalidated;
#endif
}

RCT_EXPORT_MODULE(CanyonReactNativeCoverage)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
- (instancetype)init
{
  if ((self = [super init])) {
    _listener = -1;
  }
  return self;
}

- (dispatch_queue_t)methodQueue
{
  static dispatch_queue_t queue;
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    queue = dispatch_queue_create("org.canyonjs.react-native-coverage", DISPATCH_QUEUE_SERIAL);
  });
  return queue;
}

- (void)closeRequest:(BOOL)success
{
  if (_requestChannel != nil) {
    dispatch_io_close(_requestChannel, success ? 0 : DISPATCH_IO_STOP);
    _requestChannel = nil;
  }
  _requestId = nil;
  _requestDelivered = NO;
  RCTPromiseResolveBlock resolve = _responseResolve;
  _responseResolve = nil;
  if (resolve != nil && !_invalidated) {
    resolve(@(success));
  }
}

- (void)completeRequest:(NSString *)requestId success:(BOOL)success
{
  if ([_requestId isEqualToString:requestId]) {
    [self closeRequest:success];
  }
}

- (void)acceptRequest
{
  if (_listener < 0) {
    return;
  }
  int client = accept(_listener, nullptr, nullptr);
  if (client < 0) {
    return;
  }

  // 每次只保留一个请求；宿主提前断开时，写入失败不会给进程发送 SIGPIPE。
  int noSigPipe = 1;
  if (_requestChannel != nil || setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &noSigPipe, sizeof(noSigPipe)) < 0) {
    close(client);
    return;
  }
  dispatch_queue_t queue = [self methodQueue];
  _requestChannel = dispatch_io_create(DISPATCH_IO_STREAM, client, queue, ^(int error) {
    close(client);
  });
  _requestId = [NSUUID UUID].UUIDString.lowercaseString;
  NSString *requestId = _requestId;
  __weak CanyonReactNativeCoverage *weakSelf = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 12 * NSEC_PER_SEC), queue, ^{
    [weakSelf completeRequest:requestId success:NO];
  });
}

- (void)dealloc
{
  if (_acceptTimer != nil) {
    dispatch_source_cancel(_acceptTimer);
  }
  if (_listener >= 0) {
    close(_listener);
  }
  if (_requestChannel != nil) {
    dispatch_io_close(_requestChannel, DISPATCH_IO_STOP);
  }
}
#endif

- (void)invalidate
{
#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
  _invalidated = YES;
  if (_acceptTimer != nil) {
    dispatch_source_cancel(_acceptTimer);
    _acceptTimer = nil;
  }
  if (_listener >= 0) {
    close(_listener);
    _listener = -1;
  }
  [self closeRequest:NO];
#endif
}

- (void)start:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
  if (!_invalidated) {
    if (_listener < 0) {
      _listener = OpenCoverageListener();
      if (_listener < 0) {
        NSError *error = [NSError errorWithDomain:NSPOSIXErrorDomain code:errno userInfo:nil];
        reject(@"E_NATIVE_COVERAGE_IO", @"无法监听覆盖率端口 127.0.0.1:18687。", error);
        return;
      }

      // 定时尝试非阻塞 accept；失效时可立即关闭监听描述符，让新运行时重新绑定端口。
      _acceptTimer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, [self methodQueue]);
      __weak CanyonReactNativeCoverage *weakSelf = self;
      dispatch_source_set_event_handler(_acceptTimer, ^{
        [weakSelf acceptRequest];
      });
      dispatch_source_set_timer(_acceptTimer, DISPATCH_TIME_NOW, 100 * NSEC_PER_MSEC, 20 * NSEC_PER_MSEC);
      dispatch_resume(_acceptTimer);
    }
    resolve(@YES);
    return;
  }
#endif
  resolve(@NO);
}

- (void)readRequest:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
  if (_requestId != nil && !_requestDelivered) {
    _requestDelivered = YES;
    resolve(_requestId);
    return;
  }
#endif
  resolve(@"");
}

- (void)respond:(NSString *)requestId
           json:(NSString *)json
        resolve:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject
{
#if TARGET_OS_SIMULATOR && CANYON_REACT_NATIVE_COVERAGE
  if (_requestDelivered && _responseResolve == nil && [_requestId isEqualToString:requestId]) {
    NSString *bundleId = NSBundle.mainBundle.bundleIdentifier;
    if (bundleId.length == 0 || json.length == 0) {
      [self closeRequest:NO];
      resolve(@NO);
      return;
    }
    NSData *data = [[NSString stringWithFormat:@"%@\n%@", bundleId, json] dataUsingEncoding:NSUTF8StringEncoding];
    _responseResolve = [resolve copy];
    dispatch_queue_t queue = [self methodQueue];
    // 保留 UTF-8 缓冲区到异步写入结束，关闭连接后宿主通过 EOF 确认消息边界。
    dispatch_data_t bytes = dispatch_data_create(data.bytes, data.length, queue, ^{
      (void)data;
    });
    __weak CanyonReactNativeCoverage *weakSelf = self;
    dispatch_io_write(_requestChannel, 0, bytes, queue, ^(bool done, dispatch_data_t remaining, int error) {
      if (done) {
        [weakSelf completeRequest:requestId success:error == 0];
      }
    });
    return;
  }
#endif
  resolve(@NO);
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeCanyonReactNativeCoverageSpecJSI>(params);
}

@end
