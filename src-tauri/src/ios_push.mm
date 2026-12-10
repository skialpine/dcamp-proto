#import <BackgroundTasks/BackgroundTasks.h>
#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>
#import <objc/runtime.h>
#include <cstring>

using DcampPushCallback = void (*)(const char *);
static DcampPushCallback onDeviceToken;
static DcampPushCallback onOpenRoute;
static void (*onRegistrationFailure)(bool);

@interface DcampPushResponseDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation DcampPushResponseDelegate

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
    BOOL isRemote = [notification.request.trigger isKindOfClass:UNPushNotificationTrigger.class];
    completionHandler(isRemote ? (UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionSound) : 0);
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
 didReceiveNotificationResponse:(UNNotificationResponse *)response
          withCompletionHandler:(void (^)(void))completionHandler {
    UNNotificationRequest *request = response.notification.request;
    if ([response.actionIdentifier isEqualToString:UNNotificationDefaultActionIdentifier] &&
        [request.trigger isKindOfClass:UNPushNotificationTrigger.class]) {
        id route = request.content.userInfo[@"route"];
        id person = request.content.userInfo[@"person_id"];
        if ([person isKindOfClass:NSNumber.class]) {
            person = [person stringValue];
        }
        if ([route isKindOfClass:NSString.class] && [route length] > 0 && [route length] <= 1024 &&
            [person isKindOfClass:NSString.class] && [person length] > 0 && [person length] <= 32) {
            NSData *data = [NSJSONSerialization dataWithJSONObject:@{@"route": route, @"person_id": person}
                                                            options:0 error:nullptr];
            NSString *envelope = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
            dispatch_async(dispatch_get_main_queue(), ^{
                const char *utf8 = envelope.UTF8String;
                if (utf8 && std::strlen(utf8) == [envelope lengthOfBytesUsingEncoding:NSUTF8StringEncoding]) {
                    onOpenRoute(utf8);
                }
            });
        }
    }
    completionHandler();
}

@end

static DcampPushResponseDelegate *responseDelegate;

extern "C" void dcamp_ios_prepare_push(DcampPushCallback token, DcampPushCallback route) {
    if (![NSThread isMainThread] || !token || !route) {
        NSLog(@"dcamp push preparation requires the main thread and both Rust callbacks");
        return;
    }

    // An upgrade from the polling build can still have an outstanding refresh.
    NSString *pollTask = @"com.decentespresso.dcamp.prototype.notification-refresh";
    [BGTaskScheduler.sharedScheduler registerForTaskWithIdentifier:pollTask usingQueue:nil
        launchHandler:^(__kindof BGTask *task) { [task setTaskCompletedWithSuccess:YES]; }];
    [BGTaskScheduler.sharedScheduler cancelTaskRequestWithIdentifier:pollTask];

    UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
    if (center.delegate && center.delegate != responseDelegate) {
        NSLog(@"dcamp push preparation found an existing notification center delegate");
        return;
    }

    if (!responseDelegate) {
        onDeviceToken = token;
        onOpenRoute = route;
        responseDelegate = [DcampPushResponseDelegate new];
    }
    center.delegate = responseDelegate;
}

static void didRegister(id, SEL, UIApplication *, NSData *token) {
    const unsigned char *bytes = static_cast<const unsigned char *>(token.bytes);
    NSMutableString *hex = [NSMutableString stringWithCapacity:token.length * 2];
    for (NSUInteger index = 0; index < token.length; ++index) {
        [hex appendFormat:@"%02x", static_cast<unsigned int>(bytes[index])];
    }
    onDeviceToken(hex.UTF8String);
}

static void didFailToRegister(id, SEL, UIApplication *, NSError *error) {
    NSLog(@"dcamp APNs registration failed (%@ %ld)", error.domain, (long)error.code);
    onRegistrationFailure(false);
}

static BOOL installRegistrationCallbacks(id<UIApplicationDelegate> delegate) {
    if (!delegate) {
        return NO;
    }

    // Add only the APNs selectors to Tao's existing delegate class.
    Class delegateClass = object_getClass(delegate);
    SEL success = @selector(application:didRegisterForRemoteNotificationsWithDeviceToken:);
    SEL failure = @selector(application:didFailToRegisterForRemoteNotificationsWithError:);
    IMP successImplementation = reinterpret_cast<IMP>(didRegister);
    IMP failureImplementation = reinterpret_cast<IMP>(didFailToRegister);
    Method existingSuccess = class_getInstanceMethod(delegateClass, success);
    Method existingFailure = class_getInstanceMethod(delegateClass, failure);
    if ((existingSuccess && method_getImplementation(existingSuccess) != successImplementation) ||
        (existingFailure && method_getImplementation(existingFailure) != failureImplementation)) {
        return NO;
    }
    return (existingSuccess || class_addMethod(delegateClass, success, successImplementation, "v@:@@")) &&
           (existingFailure || class_addMethod(delegateClass, failure, failureImplementation, "v@:@@"));
}

extern "C" void dcamp_ios_start_push(void (*failure)(bool)) {
    dispatch_async(dispatch_get_main_queue(), ^{
        onRegistrationFailure = failure;
        UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
        if (!responseDelegate || center.delegate != responseDelegate) {
            onRegistrationFailure(false);
            return;
        }

        UIApplication *application = UIApplication.sharedApplication;
        if (!installRegistrationCallbacks(application.delegate)) {
            NSLog(@"dcamp push could not attach APNs registration callbacks");
            onRegistrationFailure(false);
            return;
        }

        [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert |
                                                 UNAuthorizationOptionBadge |
                                                 UNAuthorizationOptionSound)
                              completionHandler:^(BOOL granted, NSError *error) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (!granted || error) {
                    onRegistrationFailure(!error);
                    if (error) {
                        NSLog(@"dcamp notification authorization failed (%@ %ld)", error.domain, (long)error.code);
                    }
                    return;
                }
                [application registerForRemoteNotifications];
            });
        }];
    });
}
