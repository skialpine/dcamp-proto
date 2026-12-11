package com.decentespresso.dcamp.prototype

private val routePattern = Regex(
  """/(?:message/[0-9]+(?:\?c=[0-9]+)?|(?:pings|dm)/[0-9]+(?:\?m=[0-9]+)?|chat(?:\?m=[0-9]+)?|room/[0-9]+|activity|reactions)"""
)

internal fun isNotificationRoute(route: String): Boolean = routePattern.matches(route.removePrefix("#"))
