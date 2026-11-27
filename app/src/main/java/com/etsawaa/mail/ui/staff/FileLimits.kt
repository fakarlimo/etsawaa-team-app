package com.etsawaa.mail.ui.staff

import java.io.InputStream
import java.io.ByteArrayOutputStream

fun InputStream.readBounded(limit: Int): ByteArray {
    val out=ByteArrayOutputStream()
    val buffer=ByteArray(8192)
    while(true){val n=read(buffer);if(n<0)break;require(out.size()+n<=limit);out.write(buffer,0,n)}
    return out.toByteArray()
}
