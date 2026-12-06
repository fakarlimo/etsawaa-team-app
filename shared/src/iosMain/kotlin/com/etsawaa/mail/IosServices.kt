package com.etsawaa.mail

/** The Swift host owns native presenters and delegates for their entire presentation. */
interface IosServices {
    val supportDirectory: String
    val cacheDirectory: String
    val language: String

    fun pick(mode: String, mimeTypes: List<String>, receiver: IosFilesReceiver)
    fun mimeType(path: String): String
    fun openUrl(url: String): Boolean
    fun openSettings()
    fun setClipboard(text: String, sensitive: Boolean)
    fun share(path: String, receiver: IosPermissionReceiver)
    fun printHtml(html: String, jobName: String)
    fun requestMicrophone(receiver: IosPermissionReceiver)
    fun requestNotifications()
    fun recordVoice(path: String): IosRecording?
    fun createVoicePlayer(): IosVoicePlayer

    fun getSecret(name: String): String?
    fun setSecret(name: String, value: String?): Boolean
    fun postNotification(id: String, title: String, body: String, route: String, owner: String)
    fun removeNotifications(ids: List<String>)
    fun removeNotificationsWithPrefix(prefix: String)
    fun updateStatusBar(dark: Boolean, hero: Boolean)
    /** True when the system tab bar should be used (iOS 26+: Liquid Glass). */
    val nativeTabBar: Boolean
    fun showTabs(keys: List<String>, labels: List<String>, active: String, mailBadge: Int)
    fun hideTabs()
}

interface IosFilesReceiver {
    fun received(paths: List<String>)
}

interface IosPermissionReceiver {
    fun received(allowed: Boolean)
}

interface IosRecording {
    fun close()
}

interface IosVoicePlayer {
    fun play(url: String, receiver: IosPermissionReceiver)
    fun pause()
    fun resume()
    fun dispose()
}

interface IosRefreshReceiver {
    fun completed(success: Boolean)
}
