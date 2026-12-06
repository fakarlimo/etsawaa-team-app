package com.etsawaa.mail.ui.staff

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.staff.StaffRepository
import com.etsawaa.mail.ui.kit.InitialsAvatar
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** Small in-memory cache for private portal images (avatars, merchant photos) read through signed URLs. */
object PortalImages {
    private val cache = LinkedHashMap<String, ImageBitmap>()
    private var cacheBytes = 0L
    private val cacheLock = PlatformLock()
    private fun size(image: ImageBitmap) = image.width.toLong() * image.height * 4

    private fun cacheImage(key: String, image: ImageBitmap) = cacheLock.locked {
        cache.remove(key)?.let { cacheBytes -= size(it) }
        cache[key] = image
        cacheBytes += size(image)
        while (cacheBytes > 24 * 1024 * 1024) {
            val oldest = cache.entries.first()
            cacheBytes -= size(oldest.value)
            cache.remove(oldest.key)
        }
    }
    private val downloads = Semaphore(2)
    private val locks = HashMap<String, Mutex>()

    fun cached(key: String): ImageBitmap? = cacheLock.locked { cache.remove(key)?.also { cache[key] = it } }

    suspend fun load(repo: StaffRepository, bucket: String, path: String, maxSide: Int = 512): ImageBitmap? {
        val epoch = repo.generation
        val key = "$bucket/$path@$maxSide"
        cached(key)?.let { return it }
        val lock = cacheLock.locked { locks.getOrPut(key) { Mutex() } }
        return lock.withLock {
            cached(key) ?: runCatching {
                downloads.withPermit {
                    val url = repo.client.signedUrl(bucket, path, 600)
                    val bytes = repo.client.download(url)
                    withContext(Dispatchers.Default) { decode(bytes, maxSide) }
                }
            }.getOrNull()?.takeIf { epoch == repo.generation }?.also { cacheImage(key, it) }
        }
    }

    fun decode(bytes: ByteArray, maxSide: Int): ImageBitmap? = decodeImage(bytes, maxSide)

    fun clear() = cacheLock.locked {
        cache.clear()
        cacheBytes = 0
    }
}

/** A person's photo if they have one, otherwise their initial. */
@Composable
fun Avatar(userId: String?, name: String, size: Dp = 42.dp, path: String? = null, square: Boolean = false) {
    val repo = LocalStaff.current
    val avatarPath = path ?: repo.avatarPath(userId)
    var bitmap by remember(avatarPath) { mutableStateOf(avatarPath?.let { PortalImages.cached("avatars/$it@256") }) }
    LaunchedEffect(avatarPath) { if (avatarPath != null && bitmap == null) bitmap = PortalImages.load(repo, "avatars", avatarPath, 256) }
    val shape = if (square) RoundedCornerShape(size / 3) else CircleShape
    val b = bitmap
    if (b != null) Image(b, name, Modifier.size(size).clip(shape), contentScale = ContentScale.Crop)
    else InitialsAvatar(name, size, bg = colorFor(userId ?: name), square = square)
}

@Composable
fun PortalImage(bucket: String, path: String, contentDescription: String?, modifier: Modifier, maxSide: Int = 512) {
    val repo = LocalStaff.current
    var bitmap by remember(path) { mutableStateOf(PortalImages.cached("$bucket/$path@$maxSide")) }
    LaunchedEffect(path) { if (bitmap == null) bitmap = PortalImages.load(repo, bucket, path, maxSide) }
    val b = bitmap
    if (b != null) Image(b, contentDescription, modifier, contentScale = ContentScale.Crop)
    else Box(modifier.background(pal.surfaceElevated))
}

private val AVATAR_COLORS = listOf(Color(0xFFD0201A), Color(0xFF3F63A8), Color(0xFF1F7A45), Color(0xFF7A4D00), Color(0xFF6B3FA0), Color(0xFF17120F))

@Composable
private fun colorFor(seed: String): Color = AVATAR_COLORS[(seed.hashCode() and 0x7fffffff) % AVATAR_COLORS.size].let {
    if (pal.isDark && it == Color(0xFF17120F)) Color(0xFF4A3F39) else it
}
