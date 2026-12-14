// Dimensions are in local meters. The spacing is a candidate pitch before
// site masks. Each species keeps its own thinning distances and root clearance.
function profile(label, habitat, height, pitch, clearance, flex, detail, mid, green, gold, blooms=false){
  const basal=habitat==='pasture'
  return Object.freeze({label,habitat,height,rowSpacing:pitch,spacing:pitch*.91,
    clearance,flex,detail,mid,green,gold,blooms,basal,branched:true,
    spread:basal?.22:.29,retention:basal?.72:.81,floor:basal?.16:.45,thin:basal?.32:.11,
    earth:habitat==='water'?0x3c3225:0x493821})
}

export const wildPlantProfiles=Object.freeze({
  whiteClover:profile('White clover','pasture',.074,.133,.035,.15,1.12,2.95,0x538535,0x97a04e,true),
  daisy:profile('Daisy','pasture',.068,.143,.038,.21,1.15,3.35,0x608638,0xa48e44,true),
  plantain:profile('Broadleaf plantain','pasture',.112,.208,.078,.115,1.34,3.6,0x477637,0x9e8748),
  dandelion:profile('Dandelion','pasture',.125,.216,.082,.20,1.44,3.75,0x648933,0xb19047,true),
  stonecrop:profile('Stonecrop','wall',.095,.148,.063,.071,1.42,3.1,0x739535,0xbb8736,true),
  wallFern:profile('Wall fern','wall',.15,.198,.071,.165,1.6,3.8,0x47732e,0x738a37),
  wildCarrot:profile('Wild carrot','verge',.96,.325,.075,.32,2.74,6.54,0x698635,0xa38e46,true),
  chicory:profile('Chicory','verge',1.03,.319,.082,.35,2.7,6.84,0x5e8039,0x998440,true),
  bugloss:profile("Viper's bugloss",'verge',.86,.284,.079,.26,2.58,6.35,0x557c4e,0x97783f,true),
  mullein:profile('Great mullein','verge',1.62,.49,.19,.15,3.22,7.44,0x85965b,0x928041,true),
  yarrow:profile('Yarrow','verge',.68,.243,.072,.3,2.35,5.72,0x537734,0xa79554,true),
  woodFern:profile('Wood fern','woodland',.82,.656,.26,.16,3.15,7.35,0x375d27,0xa47330),
  sedge:profile('Sedge','water',.62,.248,.082,.35,2.77,6.7,0x63833a,0xac974b),
  rush:profile('Rush','water',.8,.22,.07,.29,2.54,6.02,0x507332,0x8c7c40),
  cattail:profile('Cattail','water',1.65,.304,.104,.23,3.3,7.84,0x50732a,0xab8b3e),
  yellowIris:profile('Yellow flag iris','water',.91,.331,.13,.224,2.85,6.4,0x517942,0xaaa654,true)
})

export const climberProfiles=Object.freeze({
  ivy:Object.freeze({label:'Ivy',height:2.1,internode:.081,leaf:.112,girth:.0095,fan:.32,
    green:0x23532c,tips:0x669044,ripe:0x3a6232,detail:2.2,mid:5.7}),
  virginiaCreeper:Object.freeze({label:'Virginia creeper',height:2.38,internode:.133,leaf:.144,girth:.008,fan:.44,
    green:0x376627,tips:0x91aa43,ripe:0xb52926,detail:2.82,mid:6.7}),
  houseVine:Object.freeze({label:'House grapevine',height:2.24,internode:.167,leaf:.189,girth:.035,fan:.49,
    green:0x46681e,tips:0x99b941,ripe:0xd08b2b,detail:3.58,mid:7.85})
})
