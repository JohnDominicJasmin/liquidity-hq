export interface Secret {
  n: number;
  name: string;
  cat: 'hunt' | 'time' | 'trap' | 'psych';
  text: string;
}

export const SECRETS: Secret[] = [
  { n: 1, name: 'The only truth', cat: 'hunt', text: 'The market is not trying to go up or down. It is only trying to go where the stops are. Everything else is noise created to get price there.' },
  { n: 2, name: 'Liquidity is the only religion', cat: 'hunt', text: 'Big players find where the most money is vulnerable on the liquidation map, engineer the cheapest path to it, then take it. That is the entire game.' },
  { n: 3, name: 'Read the liquidation heatmap', cat: 'hunt', text: 'Brighter zones on a liquidation heatmap mean more estimated liquidations at that price. It shows where positions would be forced to close, not where price will go.' },
  { n: 4, name: 'Tightness beats dollar size', cat: 'hunt', text: 'A bright $80M cluster in a 1-2% range hits harder than a dark $400M cluster spread over 10%+. Density and brightness matter 10x more than dollar amount.' },
  { n: 5, name: 'The magnet effect', cat: 'hunt', text: 'Once price gets within 0.8% of a massive cluster it often gets pulled in. The closer it gets, the harder it accelerates. That final sprint is the fastest part of the whole raid.' },
  { n: 6, name: 'The 2.5% rule', cat: 'hunt', text: 'Price moves more than 2.5% in under 30 minutes with almost no pullback = the signature of a liquidity raid, not a real trend. Real moves breathe and pull back. Raids rip straight through.' },
  { n: 7, name: 'Double cluster rule', cat: 'hunt', text: 'Strongest moves happen when two big liquidity pools are stacked close together. Price sweeps both in one violent move - first one side, immediately the other. Two stacked pools is the cleanest version of this pattern.' },
  { n: 8, name: 'The 3-touch rule', cat: 'hunt', text: 'Any pool that gets swept and fails to reverse strongly will get raided again within 48 hours. First touch = warning. Second = setup. Third = slaughter.' },
  { n: 9, name: 'Equal and opposite', cat: 'hunt', text: 'A raid up is often followed by a similar-sized raid down within 48-72 hours. They rarely leave one side of the book unbalanced, so after a short squeeze the longs are the side left exposed.' },
  { n: 10, name: 'Post-raid collapse', cat: 'hunt', text: 'Traders often see the most violent moves fade within 4-6 hours after the main liquidity is taken. The fuel is gone, and price often goes flat or reverses. Many watch for this fade after the touch.' },
  { n: 11, name: 'The iceberg', cat: 'hunt', text: 'Bright yellow on Coinglass is only part of the actual liquidity. Real monster clusters are in private order books and OTC desks - invisible until they get hit.' },
  { n: 12, name: 'The nuclear setup', cat: 'hunt', text: 'Traders often rate this the strongest alignment: a massive bright cluster, an extremely high funding rate and price crabbing for 48+ hours. When all three line up, past moves have sometimes run double digits in hours. It is a pattern, not a promise.' },
  { n: 13, name: 'Funding rate divergence', cat: 'hunt', text: 'Extremely high positive funding (longs paying) but price keeps pumping = classic sign a short squeeze is being manufactured. They are using the longs own greed against them.' },
  { n: 14, name: 'Exhaustion spike signal', cat: 'hunt', text: 'When funding goes parabolic while price is raiding a zone, traders often read that as the top of the squeeze. Extreme funding during the raid is the moment many watch for exhaustion.' },
  { n: 15, name: 'The 90-minute rule', cat: 'time', text: 'After any major raid: first 30 minutes = chaos and fake moves. Next 60 minutes = real directional move emerges. Most people trade the first 30 and get wrecked.' },
  // Times stated in UTC so they read the same for every trader. The operator-timezone ranges
  // these used to carry were converted 1:1 - the only correction is n16's
  // parenthetical, which said "Monday 00:30-02:30 UTC" while the other range in
  // the same sentence (and isGodTier() in lib/session.ts) both mean
  // Sunday 15:00-19:00 UTC. Playbook was teaching a window the signal engine
  // doesn't use.
  { n: 16, name: 'Sunday night is hunting season', cat: 'time', text: 'Sunday 15:00–19:00 UTC. Lowest volume of the entire week. Retail asleep. Easiest time to move price with minimum capital.' },
  { n: 17, name: 'The 20:45 UTC rule', cat: 'time', text: '20:00–20:45 UTC falls inside the Prime window (18:00–21:00 UTC). This playbook keeps an eye on it for reversals. We have not measured how often reversals happen here compared with other times of day.' },
  { n: 18, name: 'Dead quiet = storm coming', cat: 'time', text: 'The most boring flat 4H periods are often what precedes a violent raid. When Twitter is silent and volume is near zero - that is when they are loading positions. Stay alert.' },
  // Kept at 09:30 UTC - the number this entry already stated in its own name.
  // Note it sits inside, not at the start of, isLondon()'s 07:00-10:00 UTC
  // window; left as written rather than snapped to the window boundary, since
  // it describes a specific observed move rather than the session open itself.
  { n: 19, name: 'London open fake (09:30 UTC)', cat: 'time', text: 'Around 09:30–10:00 UTC, traders often watch for a fake move first. It tends to shake out early positions before the real daily direction shows up. Many wait for that first move to settle.' },
  { n: 20, name: '48-hour coil rule', cat: 'time', text: 'Bitcoin stuck in a tight range for 48+ hours is how a violent raid gets set up. The longer the range, the bigger the spring that gets released.' },
  { n: 21, name: 'Bait candle', cat: 'trap', text: 'They create one extremely clean beautiful candle on the 15min or 1H chart to make retail think this is the real move. Once retail FOMOs in, the reversal comes. That clean candle is pure bait.' },
  { n: 22, name: 'Stop sweep - they hunt in pairs', cat: 'trap', text: 'Massive wick up takes out the shorts first. Then immediately a wick down takes out the new longs who just bought the breakout. Two hunts, one move. Called a stop sweep.' },
  { n: 23, name: 'The head fake', cat: 'trap', text: 'Price breaks a level cleanly, retail piles in, then within 20-40 minutes reverses violently. The cleaner the breakout looks, the faster the reversal comes.' },
  { n: 24, name: 'Silence before the scream', cat: 'trap', text: 'In the 10-15 minutes before some major raids, order flow goes quiet: the spread tightens and volume drops almost to nothing. Traders often treat that silence as a tell.' },
  { n: 25, name: 'Never trust the first move after news', cat: 'trap', text: 'Many traders treat the first 30-45 minutes after big news as the fake move designed to trap retail, and watch for the real directional move on the second leg.' },
  { n: 26, name: 'They fade the news not follow it', cat: 'trap', text: 'Good news = short squeeze first, then dump. Bad news = long squeeze first, then pump. The sharper the headline, the more likely they do the exact opposite of what retail expects.' },
  { n: 27, name: 'The ghost cluster', cat: 'trap', text: 'A bright zone that disappears from the heatmap while price is still 1% away often means big players already took it OTC. Traders watch for exactly this: a zone vanishing before price reaches it.' },
  { n: 28, name: 'The reversal fake', cat: 'trap', text: 'Right after raiding a major pool they do one clean strong candle in the same direction to trap late FOMO traders, then immediately reverse. That final clean candle is the last trap.' },
  { n: 29, name: 'The silent killer', cat: 'trap', text: 'Most dangerous raid has zero big candles. Price slowly grinds into the zone on tiny 0.2% candles for 4-6 hours. Retail gets bored and closes positions early, then it explodes.' },
  { n: 30, name: 'The previous day high/low trap', cat: 'trap', text: 'Strongest fakeouts happen exactly at the previous day high or low. That is where the most amateur stops are placed. They hit those levels with surgical precision.' },
  { n: 31, name: 'TA is the target not the map', cat: 'psych', text: 'Whales look at TA charts to see exactly where retail has stacked their stops. The more obvious the chart pattern, the more likely it is a trap. They weaponize your own analysis against you.' },
  { n: 32, name: 'They hunt the winners too', cat: 'psych', text: 'Most dangerous time to be long is right after a massive short squeeze. They slaughter the shorts, let the longs feel like geniuses, then slaughter those same longs. They hunt the confident.' },
  { n: 33, name: 'News is the cleanup crew', cat: 'psych', text: 'They decide where to raid liquidity first, push price there, then the news appears to justify the move. They move first. News comes after as the story retail tells themselves about why it happened.' },
  { n: 34, name: 'YouTube lines are kill targets', cat: 'psych', text: 'When thousands of analysts draw the same line at a level and scream breakout, whales see that too. They know exactly where the crowd is gathering and they treat it as a feeding frenzy.' },
  { n: 35, name: 'Crowd consensus is a warning sign', cat: 'psych', text: 'When everyone on Twitter and Reddit is extremely bullish or bearish at the same time, traders often read it as a crowded trade and a warning: a one-sided crowd is what a reversal tends to hit. Maximum consensus is often read as maximum risk.' },
  { n: 36, name: 'Scheduled buys cluster', cat: 'psych', text: 'People who buy a fixed amount on a fixed schedule often buy around the same dates. We have not measured whether that affects price.' },
  { n: 37, name: 'Large accounts can move a market', cat: 'psych', text: 'A few very large accounts can move a market more than many small ones. How large, and how many, is not something we know.' },
  { n: 38, name: 'What order flow data is', cat: 'psych', text: 'Order flow data is a record of orders and trades. Large firms use paid data feeds. We do not know what any one firm sees or does with it.' },
  { n: 39, name: 'The real bosses stay flat', cat: 'psych', text: 'The absolute top players sit out far more than they trade. They wait for the setup they want, take what it gives, then disappear. Patience is the real edge. Activity is for retail.' },
  { n: 40, name: 'No bull or bear market - only liquidity cycles', cat: 'psych', text: 'There are only periods when liquidity is stacked on one side and periods when it is stacked on the other. The moment one side is cleared, the hunt begins on the opposite side. That is the only cycle.' },
  { n: 41, name: 'The scar level', cat: 'hunt', text: 'Every major raid leaves a long wick scar on the chart. The next time price returns to that exact wick level, watch for a reaction. Traders remember where they were last wicked out and they leave orders there, which is what makes the level matter.' },
  { n: 42, name: 'Entering ahead of the raid', cat: 'hunt', text: 'Some traders enter 0.5-1% before the liquidity zone rather than at it, so they are already riding the wave before the cascade starts. It is also a way to be early and wrong.' },
  { n: 43, name: 'The mirror raid', cat: 'hunt', text: 'They often run the exact same playbook in the opposite direction within 72 hours. Same wick, same speed, same fakeout. After hunting shorts, they come back to hunt the new longs.' },
  { n: 44, name: 'Never trust three in a row', cat: 'trap', text: 'After two big clusters get raided in the same direction, be sceptical of the third. They rarely hunt the same side three times consecutively, so a direction flip is the thing to watch for.' },
  { n: 45, name: 'The phantom move', cat: 'trap', text: 'Sometimes they push price slightly first to trigger small stops, use that created momentum to hunt the much bigger pool. They manufacture liquidity then use it as fuel to eat the real target.' },
  { n: 46, name: '4H is boss level', cat: 'time', text: 'The 4H wick is the real one. They raid higher timeframe liquidity first (4H and daily) then use that momentum to clean up lower timeframes. Everything below 4H is just cleanup.' },
  { n: 47, name: 'After a 3% rip with no pullback', cat: 'hunt', text: 'Non-stop moves over 3% are often raids, not trends. Traders watch for the moment a raid stops and the first red candle closes below the high of the touch candle: many read that as the reversal beginning.' },
  { n: 48, name: 'A volume spike needs a cause', cat: 'trap', text: 'A burst of volume can come from many things. By itself it is not proof of conviction, or of anything else.' },
  { n: 49, name: 'No bright zone = they already ate it OTC', cat: 'hunt', text: 'When a massive liquidity zone gets completely ignored by price and no reaction happens, the big players already took that liquidity in the dark via OTC. The public chart becomes useless after that.' },
  { n: 50, name: 'The chart shows where the slaughter is scheduled', cat: 'psych', text: 'Technical analysis is not the direction. It is the target. Whales look at your lines, see where you put your stops, and drive price exactly there. The chart is a map of where retail will die next.' },
  { n: 51, name: 'The 3-layer filter - real vs fake liquidity', cat: 'hunt', text: 'Many traders ask every cluster to pass 3 layers: (1) Bright and tight within a 1.5-2% range. (2) Fresh: it appeared or brightened in the last 12-18 hours. (3) Price is moving aggressively toward it. When one layer fails, they treat the cluster as less reliable. It is one way to spot ghost liquidity.' },
  { n: 52, name: 'Ghost liquidity - the invisible trap', cat: 'trap', text: 'Old clusters that have been sitting untouched for 2+ days are highly suspicious. The real liquidity may have already been taken in the dark via OTC. What you see on the heatmap could be a ghost - the map looks bright but the prey is already gone.' },
  { n: 53, name: 'The already-touched cluster trap', cat: 'trap', text: 'A very bright cluster that price has already touched once and reversed from has a high chance of being already cleaned. Traders often expect a weaker reaction on a second touch: the fuel is gone.' },
  { n: 54, name: 'Sudden cluster with no volume = fake', cat: 'trap', text: 'A cluster that appears suddenly on the heatmap with no volume behind the move may be manufactured. Traders often look for volume to confirm the cluster appearing, and treat it with suspicion when it does not.' },
  { n: 55, name: 'The golden confirmation - all 3 must align', cat: 'hunt', text: 'The strongest setups traders describe have all three at once: very bright, very tight range, and price moving toward it with increasing volume. When one is missing, many consider it a different, weaker setup.' },
];

export function getDailySecret(): Secret {
  const today = new Date();
  const seed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  return SECRETS[seed % SECRETS.length];
}
