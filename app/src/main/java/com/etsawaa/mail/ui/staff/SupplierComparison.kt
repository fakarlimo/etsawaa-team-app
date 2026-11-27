package com.etsawaa.mail.ui.staff

import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.*
import kotlinx.serialization.json.*

/** Latest applicable price tier, normalized exactly like domain.comparablePrice. */
fun comparableUnitPrice(price: Double, unit: String, units: Double): Double = price / if (unit in setOf("Pack", "Roll")) units.takeIf { it > 0 } ?: 1.0 else 1.0

@Composable
fun SupplierComparisonScreen(kind: String) {
    val repo=LocalStaff.current
    val t=tr()
    val businesses=rows("business_records").rows.filter{it.str("kind")==kind && !it.bool("archived")}
    val shipping=rows("shipping_companies").rows
    val coverage=rows("shipping_coverage").rows
    val offers=rows("shipping_offers").rows
    val products=rows("packaging_products").rows
    val prices=rows("packaging_prices").rows
    var chosen by rememberSaveable { mutableStateOf("[]") }
    val selected=(Json.parseToJsonElement(chosen) as JsonArray).map{it.jsonPrimitive.content}.toSet()
    PageFrame(t("Compare"),onRefresh={repo.refreshAll()}) {
        item{Notice(t("Compare only matching units and specifications."))}
        items(businesses.size){i->val b=businesses[i];Check(b.str("name"),b.str("id") in selected){on->chosen=JsonArray((if(on)selected+b.str("id") else selected-b.str("id")).map{JsonPrimitive(it)}).toString()}}
        if(kind=="shipping"){
            val applicable=offers.filter{it.str("business_id") in selected && it.str("effective_on")<=today().toString() && (it.strOrNull("expires_on")==null || it.str("expires_on")>=today().toString())}.sortedBy{it.num("price")}
            items(applicable.size){i->val offer=applicable[i];val id=offer.str("business_id");val company=shipping.firstOrNull{it.str("business_id")==id};AppCard{
                SectionTitle(businesses.firstOrNull{it.str("id")==id}?.str("name").orEmpty())
                Info(t("Price"),money(offer.num("price"),t.arabic));Info(t("Minimum orders"),offer.str("min_orders"))
                val areas=(offer["governorates"] as? JsonArray)?.map{it.jsonPrimitive.content}.orEmpty().ifEmpty{coverage.filter{it.str("business_id")==id && it.str("kind")=="shipping"}.map{it.str("governorate")}}
                Info(t("Shipping coverage"),areas.joinToString { t(it) })
                company?.let{Info(t("Pickup type"),t.label(it.str("pickup_type")));Info(t("Pickup cost"),money(it.num("pickup_cost"),t.arabic));Info(t("Minimum orders"),it.str("pickup_min_orders"));Info(t("Return fee"),money(it.num("return_fee"),t.arabic))}
                Info(t("Notes"),offer.str("notes"))
            }}
        }else{
            val tiers=products.filter{it.str("business_id") in selected}.flatMap{p->prices.filter{it.str("product_id")==p.str("id") && it.str("effective_on")<=today().toString()}.sortedWith(compareByDescending<JsonObject>{it.str("effective_on")}.thenByDescending{it.str("created_at")}).distinctBy{it.num("min_quantity")}.map{p to it}}
            items(tiers.size){i->val(p,price)=tiers[i];AppCard{
                SectionTitle(businesses.firstOrNull{it.str("id")==p.str("business_id")}?.str("name").orEmpty())
                Info(t("Name"),p.str("name"));Info(t("Material"),p.str("material"));Info(t("Dimensions"),p.str("dimensions"))
                Info(t("Price"),money(price.num("price"),t.arabic));Info(t("Minimum quantity"),price.str("min_quantity"))
                val unit=if(p.num("units_per_pack")>1 && p.str("unit")=="Roll")"Meter" else if(p.num("units_per_pack")>1 && p.str("unit")=="Pack")"Piece" else p.str("unit")
                Info(t("Unit price")+" / "+t(unit),money(comparableUnitPrice(price.num("price"),p.str("unit"),p.num("units_per_pack")),t.arabic))
            }}
        }
    }
}
