package com.etsawaa.mail.ui.app

import android.app.Activity
import android.content.ContextWrapper
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo

/** Keep a staff form or list on one usable pane of a separating hinge, in window coordinates. */
@Composable
fun FoldSafeContent(content: @Composable BoxScope.() -> Unit) {
    val context=LocalContext.current
    val activity=remember(context){generateSequence(context){(it as? ContextWrapper)?.baseContext}.filterIsInstance<Activity>().firstOrNull()}
    val owner=LocalLifecycleOwner.current
    val info by produceState<WindowLayoutInfo?>(null,activity,owner){
        if(activity!=null)owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED){WindowInfoTracker.getOrCreate(context).windowLayoutInfo(activity).collect{value=it}}
    }
    val density=LocalDensity.current
    val rtl=LocalLayoutDirection.current==LayoutDirection.Rtl
    var origin by remember{mutableStateOf(Offset.Zero)}
    BoxWithConstraints(Modifier.fillMaxSize().onGloballyPositioned{origin=it.positionInWindow()}) {
        val hinge=info?.displayFeatures?.filterIsInstance<FoldingFeature>()?.firstOrNull{it.isSeparating}
        var width=maxWidth;var height=maxHeight;var alignment=Alignment.TopStart
        if(hinge!=null){with(density){
            if(hinge.orientation==FoldingFeature.Orientation.VERTICAL){
                val left=(hinge.bounds.left-origin.x).toDp().coerceIn(0.dp,maxWidth)
                val right=(origin.x+maxWidth.toPx()-hinge.bounds.right).toDp().coerceIn(0.dp,maxWidth)
                if(left>0.dp && right>0.dp){val preferRight=if(rtl)right>=minOf(280.dp,left) else left<minOf(280.dp,right);width=if(preferRight)right else left;alignment=if(preferRight==rtl)Alignment.TopStart else Alignment.TopEnd}
            }else{
                val top=(hinge.bounds.top-origin.y).toDp().coerceIn(0.dp,maxHeight)
                val bottom=(origin.y+maxHeight.toPx()-hinge.bounds.bottom).toDp().coerceIn(0.dp,maxHeight)
                if(top>0.dp && bottom>0.dp){val preferBottom=top<minOf(240.dp,bottom);height=if(preferBottom)bottom else top;alignment=if(preferBottom)Alignment.BottomStart else Alignment.TopStart}
            }
        }}
        Box(Modifier.align(alignment).width(width).height(height),content=content)
    }
}
