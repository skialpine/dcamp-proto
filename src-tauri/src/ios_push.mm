#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>
#import <objc/runtime.h>
#include <cstring>

using DcampPushCallback = void (*)(const char *);
static DcampPushCallback onDeviceToken;
static DcampPushCallback onOpenRoute;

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
static BOOL registrationPending;

extern "C" void dcamp_ios_prepare_push(DcampPushCallback token, DcampPushCallback route) {
    if (![NSThread isMainThread] || !token || !route) {
        NSLog(@"dcamp push preparation requires the main thread and both Rust callbacks");
        return;
    }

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
    registrationPending = NO;
    const unsigned char *bytes = static_cast<const unsigned char *>(token.bytes);
    NSMutableString *hex = [NSMutableString stringWithCapacity:token.length * 2];
    for (NSUInteger index = 0; index < token.length; ++index) {
        [hex appendFormat:@"%02x", static_cast<unsigned int>(bytes[index])];
    }
    if (hex.length > 0) {
        onDeviceToken(hex.UTF8String);
    }
}

static void didFailToRegister(id, SEL, UIApplication *, NSError *error) {
    registrationPending = NO;
    NSLog(@"dcamp APNs registration failed (%@ %ld)", error.domain, (long)error.code);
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
    IMP existingSuccess = class_getMethodImplementation(delegateClass, success);
    IMP existingFailure = class_getMethodImplementation(delegateClass, failure);
    if (existingSuccess == successImplementation && existingFailure == failureImplementation) {
        return YES;
    }
    if (class_getInstanceMethod(delegateClass, success) || class_getInstanceMethod(delegateClass, failure)) {
        return NO;
    }
    return class_addMethod(delegateClass, success, successImplementation, "v@:@@") &&
           class_addMethod(delegateClass, failure, failureImplementation, "v@:@@");
}

extern "C" void dcamp_ios_start_push(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
        if (!responseDelegate || center.delegate != responseDelegate || registrationPending) {
            return;
        }

        UIApplication *application = UIApplication.sharedApplication;
        if (!installRegistrationCallbacks(application.delegate)) {
            NSLog(@"dcamp push could not attach APNs registration callbacks");
            return;
        }

        registrationPending = YES;
        [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert |
                                                 UNAuthorizationOptionBadge |
                                                 UNAuthorizationOptionSound)
                              completionHandler:^(BOOL granted, NSError *error) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (!granted || error) {
                    registrationPending = NO;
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
