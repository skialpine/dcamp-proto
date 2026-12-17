#import <TargetConditionals.h>
#if TARGET_OS_OSX
#import <AppKit/AppKit.h>
#else
#import <BackgroundTasks/BackgroundTasks.h>
#import <UIKit/UIKit.h>
#endif
#import <UserNotifications/UserNotifications.h>
#import <WebKit/WebKit.h>

extern NSString *dcampStoredLoginToken(void);
extern BOOL dcampLoginOriginAllowed(NSString *origin);

static NSString *const taskID = @"com.decentespresso.dcamp.prototype.notification-refresh";
static NSString *const memberKey = @"DcampNotificationPollMember";
static NSString *const configuredKey = @"DcampNotificationPollConfigured";
static NSString *const deliveredKey = @"DcampNotificationPollDelivered";
static NSString *const serverKey = @"DcampNotificationPollOrigin";
static NSString *const defaultOrigin = @"https://decentespresso.com";
static NSString *const notificationPrefix = @"dcamp.poll.";
static void (*openRoute)(const char *);
#if TARGET_OS_OSX
static NSBackgroundActivityScheduler *scheduler;
#else
static bool registered;
#endif
static const NSTimeInterval refreshInterval = 15 * 60;
static NSUInteger configuration;
static int status; // 0 off, 1 requesting permission, 2 scheduled, 3 denied, 4 unavailable

static bool supportsNotifications(void) {
#if TARGET_OS_OSX
    if (@available(macOS 10.14, *)) return true;
    return false;
#else
    return true;
#endif
}

#if TARGET_OS_OSX
#pragma clang attribute push(__attribute__((availability(macos, introduced=10.14))), apply_to = any(function, objc_interface))
#endif

static NSString *memberID(id value) {
    if ([value isKindOfClass:NSNumber.class]) value = [value stringValue];
    if (![value isKindOfClass:NSString.class] || [value length] == 0 || [value length] > 20 ||
        [value rangeOfCharacterFromSet:[[NSCharacterSet characterSetWithCharactersInString:@"0123456789"] invertedSet]].location != NSNotFound) {
        return nil;
    }
    return value;
}

static void clearNotifications(void) {
    UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
    [center getDeliveredNotificationsWithCompletionHandler:^(NSArray<UNNotification *> *items) {
        NSMutableArray<NSString *> *identifiers = [NSMutableArray array];
        for (UNNotification *item in items) {
            if ([item.request.identifier hasPrefix:notificationPrefix]) {
                [identifiers addObject:item.request.identifier];
            }
        }
        [center removeDeliveredNotificationsWithIdentifiers:identifiers];
    }];
}

static bool isInBackground(void) {
#if TARGET_OS_OSX
    return !NSApp.isActive || !NSApp.keyWindow.isVisible || NSApp.keyWindow.isMiniaturized;
#else
    return UIApplication.sharedApplication.applicationState == UIApplicationStateBackground;
#endif
}

static void refresh(void (^completed)(BOOL), void (^onExpire)(dispatch_block_t));

static void cancelSchedule(void) {
#if TARGET_OS_OSX
    [scheduler invalidate];
    scheduler = nil;
#else
    [BGTaskScheduler.sharedScheduler cancelTaskRequestWithIdentifier:taskID];
#endif
}

#if !TARGET_OS_OSX
static bool schedule(void) {
    if (!registered) return false;
    BGAppRefreshTaskRequest *request = [[BGAppRefreshTaskRequest alloc] initWithIdentifier:taskID];
    request.earliestBeginDate = [NSDate dateWithTimeIntervalSinceNow:refreshInterval];
    NSError *error = nil;
    if ([BGTaskScheduler.sharedScheduler submitTaskRequest:request error:&error]) return true;
    NSLog(@"dcamp could not schedule notification refresh (%@ %ld)", error.domain, (long)error.code);
    return false;
}
#endif

@interface DcampPollDelegate : NSObject <NSURLSessionTaskDelegate, UNUserNotificationCenterDelegate>
@end
@implementation DcampPollDelegate
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
 willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
 didReceiveNotificationResponse:(UNNotificationResponse *)response
 withCompletionHandler:(void (^)(void))completionHandler {
    UNNotificationRequest *request = response.notification.request;
    NSDictionary *info = request.content.userInfo;
    if ([response.actionIdentifier isEqualToString:UNNotificationDefaultActionIdentifier] &&
        [request.identifier hasPrefix:notificationPrefix] && memberID(info[@"person_id"]) &&
        [info[@"route"] isKindOfClass:NSString.class] && [info[@"route"] length] <= 512) {
        NSData *data = [NSJSONSerialization dataWithJSONObject:info options:0 error:nullptr];
        NSString *envelope = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        if (envelope.UTF8String) openRoute(envelope.UTF8String);
    }
    completionHandler();
}
@end

static id delegate;

static void get(NSURLSession *session, NSDictionary *headers, NSURL *api, NSString *action,
                void (^completion)(NSDictionary *)) {
    NSURL *url = [NSURL URLWithString:[api.absoluteString stringByAppendingFormat:@"?action=%@", action]];
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];
    request.allHTTPHeaderFields = headers;
    NSURLSessionDataTask *task = [session dataTaskWithRequest:request completionHandler:
        ^(NSData *data, NSURLResponse *response, NSError *error) {
            id result = nil;
            if (!error && [(NSHTTPURLResponse *)response statusCode] == 200 && data) {
                result = [NSJSONSerialization JSONObjectWithData:data options:0 error:nullptr];
            }
            dispatch_async(dispatch_get_main_queue(), ^{
                completion([result isKindOfClass:NSDictionary.class] && ![result[@"ok"] isEqual:@NO] ? result : nil);
            });
        }];
    [task resume];
}

static NSDictionary *cookieHeaders(NSArray<NSHTTPCookie *> *cookies, NSURL *url) {
    NSMutableArray<NSHTTPCookie *> *matching = [NSMutableArray array];
    for (NSHTTPCookie *cookie in cookies) {
        NSString *domain = cookie.domain.lowercaseString;
        NSString *path = cookie.path;
        BOOL domainMatches = [domain isEqualToString:url.host] ||
            ([domain hasPrefix:@"."] && [[@"." stringByAppendingString:url.host] hasSuffix:domain]);
        BOOL pathMatches = [path isEqualToString:url.path] ||
            [url.path hasPrefix:[path hasSuffix:@"/"] ? path : [path stringByAppendingString:@"/"]];
        if (domainMatches && pathMatches && (!cookie.expiresDate || cookie.expiresDate.timeIntervalSinceNow > 0)) {
            [matching addObject:cookie];
        }
    }
    return [NSHTTPCookie requestHeaderFieldsWithCookies:matching];
}

static void pollHeaders(NSString *origin, NSURL *api, void (^ready)(NSDictionary *)) {
    NSString *token = dcampLoginOriginAllowed(origin) ? dcampStoredLoginToken() : nil;
    if (token.length) {
        ready(@{@"Authorization":[@"Bearer " stringByAppendingString:token]});
        return;
    }
    [WKWebsiteDataStore.defaultDataStore.httpCookieStore getAllCookies:^(NSArray<NSHTTPCookie *> *cookies) {
        ready(cookieHeaders(cookies, api));
    }];
}

static void refresh(void (^completed)(BOOL), void (^onExpire)(dispatch_block_t)) {
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSString *member = [defaults stringForKey:memberKey];
    if (!member || !isInBackground()) {
        completed(YES);
        return;
    }

    NSString *origin = [defaults stringForKey:serverKey] ?: defaultOrigin;
    NSURL *api = [NSURL URLWithString:[origin stringByAppendingString:@"/support/dcamp/api.adp"]];
    NSURLSessionConfiguration *options = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    options.HTTPShouldSetCookies = NO;
    options.HTTPCookieStorage = nil;
    options.timeoutIntervalForRequest = 8;
    NSURLSession *session = [NSURLSession sessionWithConfiguration:options delegate:delegate delegateQueue:nil];
    NSUInteger started = configuration;
    __block BOOL finished = NO;
    void (^finish)(BOOL) = ^(BOOL success) {
        if (finished) return;
        finished = YES;
        [session invalidateAndCancel];
        completed(success);
    };
    onExpire(^{ dispatch_async(dispatch_get_main_queue(), ^{ finish(NO); }); });
    bool (^valid)(void) = ^{
        return !finished && started == configuration && isInBackground();
    };

    UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
    [center getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (!valid()) { finish(YES); return; }
            if (settings.authorizationStatus != UNAuthorizationStatusAuthorized) {
                status = 3;
                finish(YES);
                return;
            }
            pollHeaders(origin, api, ^(NSDictionary *headers) {
                if (!valid()) { finish(YES); return; }
                if (!headers.count) { finish(NO); return; }
                get(session, headers, api, @"bootstrap", ^(NSDictionary *bootstrap) {
                    id me = bootstrap[@"me"];
                    if (!valid() || ![me isKindOfClass:NSDictionary.class] ||
                        ![memberID(me[@"id"]) isEqualToString:member]) {
                        finish(NO);
                        return;
                    }
                    get(session, headers, api, @"notif_poll", ^(NSDictionary *response) {
                        if (!valid() || ![response[@"items"] isKindOfClass:NSArray.class]) {
                            finish(NO);
                            return;
                        }
                        NSTimeInterval cutoff = NSDate.date.timeIntervalSince1970 - 86400;
                        NSMutableDictionary *delivered = [[defaults dictionaryForKey:deliveredKey] mutableCopy]
                            ?: [NSMutableDictionary dictionary];
                        for (NSString *key in delivered.allKeys) {
                            if ([delivered[key] doubleValue] < cutoff) [delivered removeObjectForKey:key];
                        }
                        dispatch_group_t group = dispatch_group_create();
                        __block BOOL submissionsSucceeded = YES;
                        for (id item in response[@"items"]) {
                            if (![item isKindOfClass:NSDictionary.class]) continue;
                            NSString *itemID = memberID(item[@"id"]);
                            id created = item[@"created_at"];
                            if (!itemID || ![created respondsToSelector:@selector(doubleValue)] ||
                                [created doubleValue] < cutoff || delivered[itemID]) continue;
                            id route = item[@"route"];
                            if (![route isKindOfClass:NSString.class] || [route length] == 0 || [route length] > 512) route = @"/activity";
                            NSString *identifier = [NSString stringWithFormat:@"%@%@.%@", notificationPrefix, member, itemID];
                            UNMutableNotificationContent *content = [UNMutableNotificationContent new];
                            content.title = @"dcamp";
                            content.body = NSLocalizedString(@"You have new dcamp activity.", nil);
                            content.sound = UNNotificationSound.defaultSound;
                            content.userInfo = @{@"person_id": member, @"route": route};
                            delivered[itemID] = created;
                            dispatch_group_enter(group);
                            [center addNotificationRequest:[UNNotificationRequest requestWithIdentifier:identifier
                                                                                                content:content trigger:nil]
                                    withCompletionHandler:^(NSError *error) {
                                dispatch_async(dispatch_get_main_queue(), ^{
                                    if (!valid()) [UNUserNotificationCenter.currentNotificationCenter removeDeliveredNotificationsWithIdentifiers:@[identifier]];
                                    if (error) {
                                        submissionsSucceeded = NO;
                                        [delivered removeObjectForKey:itemID];
                                    }
                                    dispatch_group_leave(group);
                                });
                            }];
                        }
                        dispatch_group_notify(group, dispatch_get_main_queue(), ^{
                            if (valid()) [defaults setObject:delivered forKey:deliveredKey];
                            finish(submissionsSucceeded);
                        });
                    });
                });
            });
        });
    }];
}

extern "C" void dcamp_apple_prepare_poll(void (*route)(const char *)) {
    if (!supportsNotifications()) return;
    openRoute = route;
    delegate = [DcampPollDelegate new];
    UNUserNotificationCenter.currentNotificationCenter.delegate = delegate;
#if !TARGET_OS_OSX
    registered = [BGTaskScheduler.sharedScheduler registerForTaskWithIdentifier:taskID usingQueue:dispatch_get_main_queue()
        launchHandler:^(__kindof BGTask *task) {
            BOOL scheduled = YES;
            if ([NSUserDefaults.standardUserDefaults stringForKey:memberKey]) {
                scheduled = schedule();
                if (!scheduled) status = 4;
            }
            refresh(^(BOOL success) {
                task.expirationHandler = nil;
                [task setTaskCompletedWithSuccess:success && scheduled];
            }, ^(dispatch_block_t expire) {
                task.expirationHandler = expire;
            });
        }];
    if ([NSUserDefaults.standardUserDefaults stringForKey:memberKey]) status = registered ? 2 : 4;
#endif
}

extern "C" int dcamp_apple_poll_status(void) { return status; }

extern "C" void dcamp_apple_configure_poll(const char *identifier, const char *origin, bool ask) {
    NSString *member = identifier ? memberID(@(identifier)) : nil;
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSString *previous = [defaults stringForKey:memberKey];
    if (previous || ask) [defaults setBool:YES forKey:configuredKey];
    if (!ask && ![member isEqualToString:previous]) member = nil;
    if (!supportsNotifications()) {
        status = member ? 4 : 0;
        return;
    }
    NSUInteger started = ++configuration;
    if (!member || ![member isEqualToString:previous]) {
        [defaults removeObjectForKey:memberKey];
        [defaults removeObjectForKey:deliveredKey];
        [defaults removeObjectForKey:serverKey];
        cancelSchedule();
        clearNotifications();
    }
    status = member ? 1 : 0;
    if (!member) return;
    [defaults setObject:member forKey:memberKey];
    [defaults setObject:@(origin) forKey:serverKey];
    void (^complete)(BOOL, NSError *) = ^(BOOL allowed, NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (started != configuration) return;
            if (error || !allowed) {
                status = error ? 4 : 3;
                cancelSchedule();
                return;
            }
#if TARGET_OS_OSX
            if (!scheduler) {
                scheduler = [[NSBackgroundActivityScheduler alloc] initWithIdentifier:taskID];
                scheduler.interval = refreshInterval;
                scheduler.tolerance = 60;
                scheduler.repeats = YES;
                [scheduler scheduleWithBlock:^(NSBackgroundActivityCompletionHandler completeActivity) {
                    dispatch_async(dispatch_get_main_queue(), ^{
                        refresh(^(BOOL) {
                            completeActivity(NSBackgroundActivityResultFinished);
                        }, ^(dispatch_block_t expire) {
                            // Bound WebKit cookie lookup as well as the two HTTP requests.
                            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 25 * NSEC_PER_SEC),
                                           dispatch_get_main_queue(), expire);
                        });
                    });
                }];
            }
            status = 2;
#else
            [BGTaskScheduler.sharedScheduler getPendingTaskRequestsWithCompletionHandler:^(NSArray<BGTaskRequest *> *pending) {
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (started != configuration) return;
                    if (UIApplication.sharedApplication.backgroundRefreshStatus != UIBackgroundRefreshStatusAvailable) {
                        status = 4;
                        return;
                    }
                    for (BGTaskRequest *request in pending) {
                        if ([request.identifier isEqualToString:taskID]) {
                            status = 2;
                            return;
                        }
                    }
                    status = schedule() ? 2 : 4;
                });
            }];
#endif
        });
    };
    UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
    if (ask) {
        [center requestAuthorizationWithOptions:UNAuthorizationOptionAlert | UNAuthorizationOptionSound
                               completionHandler:^(BOOL granted, NSError *error) { complete(granted, error); }];
    } else {
        [center getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
            complete(settings.authorizationStatus == UNAuthorizationStatusAuthorized, nil);
        }];
    }
}

#if TARGET_OS_OSX
#pragma clang attribute pop
#endif
