export interface Secret {
  n: number;
  name: string;
  cat: 'hunt' | 'time' | 'trap' | 'psych';
  text: string;
}

export const SECRETS: Secret[] = [
  { n: 1, name: "Stops as a magnet", cat: 'hunt', text: "Some traders believe price is drawn toward clusters of resting stop orders and liquidations. This is a way of reading the market, not a measured rule." },
  { n: 2, name: "Following the liquidation map", cat: 'hunt', text: "Some traders use the liquidation map to see where the most leveraged positions sit, and watch whether price moves toward them. It shows estimates, not intent." },
  { n: 3, name: 'Read the liquidation heatmap', cat: 'hunt', text: 'Brighter zones on a liquidation heatmap mean more estimated liquidations at that price. It shows where positions would be forced to close, not where price will go.' },
  { n: 4, name: 'Tightness beats dollar size', cat: 'hunt', text: 'A bright $80M cluster in a 1-2% range hits harder than a dark $400M cluster spread over 10%+. Density and brightness matter 10x more than dollar amount.' },
  { n: 5, name: 'The magnet effect', cat: 'hunt', text: "Some traders say price often speeds up once it gets within about 0.8% of a large cluster. The 0.8% is a rule of thumb, not a measured distance." },
  { n: 6, name: 'The 2.5% rule', cat: 'hunt', text: 'Price moves more than 2.5% in under 30 minutes with almost no pullback = the signature of a liquidity raid, not a real trend. Real moves breathe and pull back. Raids rip straight through.' },
  { n: 7, name: 'Double cluster rule', cat: 'hunt', text: "Some traders watch for two large liquidity pools sitting close together, expecting price to sweep both in one fast move. Whether that happens more often has not been measured." },
  { n: 8, name: 'The 3-touch rule', cat: 'hunt', text: 'Any pool that gets swept and fails to reverse strongly will get raided again within 48 hours. First touch = warning. Second = setup. Third = slaughter.' },
  { n: 9, name: 'Equal and opposite', cat: 'hunt', text: "Some traders say a raid up is often followed by a similar-sized raid down within 48-72 hours. We have not measured how often that happens." },
  { n: 10, name: 'Post-raid collapse', cat: 'hunt', text: 'Traders often see the most violent moves fade within 4-6 hours after the main liquidity is taken. The fuel is gone, and price often goes flat or reverses. Many watch for this fade after the touch.' },
  { n: 11, name: 'The iceberg', cat: 'hunt', text: "Heatmap colours show only the liquidity a data provider can estimate. Some traders think larger orders sit off public books, where they cannot be seen." },
  { n: 12, name: 'The nuclear setup', cat: 'hunt', text: 'Traders often rate this the strongest alignment: a massive bright cluster, an extremely high funding rate and price crabbing for 48+ hours. When all three line up, past moves have sometimes run double digits in hours. It is a pattern, not a promise.' },
  { n: 13, name: 'Funding rate divergence', cat: 'hunt', text: "Some traders read very high positive funding with price still rising as a sign longs may be squeezed later, and others read it as a strong trend. Funding by itself does not say which." },
  { n: 14, name: 'Exhaustion spike signal', cat: 'hunt', text: 'When funding goes parabolic while price is raiding a zone, traders often read that as the top of the squeeze. Extreme funding during the raid is the moment many watch for exhaustion.' },
  { n: 15, name: 'The 90-minute rule', cat: 'time', text: 'After any major raid: first 30 minutes = chaos and fake moves. Next 60 minutes = real directional move emerges. Most people trade the first 30 and get wrecked.' },
  // Times stated in UTC so they read the same for every trader. The operator-timezone ranges
  // these used to carry were converted 1:1 - the only correction is n16's
  // parenthetical, which said "Monday 00:30-02:30 UTC" while the other range in
  // the same sentence (and isGodTier() in lib/session.ts) both mean
  // Sunday 15:00-19:00 UTC. Playbook was teaching a window the signal engine
  // doesn't use.
  { n: 16, name: "Sunday afternoon, quiet hours", cat: 'time', text: "Some traders watch Sunday 15:00-19:00 UTC because volume there is often thinner than on weekdays, which can let smaller orders move price more. We have not measured it here." },
  { n: 17, name: 'The 20:45 UTC rule', cat: 'time', text: '20:00–20:45 UTC falls inside the Prime window (18:00–21:00 UTC). This playbook keeps an eye on it for reversals. We have not measured how often reversals happen here compared with other times of day.' },
  { n: 18, name: "Quiet before big moves", cat: 'time', text: "Some traders say long, quiet stretches on the 4-hour chart are sometimes followed by sharp moves. A quiet chart does not make a big move certain." },
  // Kept at 09:30 UTC - the number this entry already stated in its own name.
  // Note it sits inside, not at the start of, isLondon()'s 07:00-10:00 UTC
  // window; left as written rather than snapped to the window boundary, since
  // it describes a specific observed move rather than the session open itself.
  { n: 19, name: 'London open fake (09:30 UTC)', cat: 'time', text: 'Around 09:30–10:00 UTC, traders often watch for a fake move first. It tends to shake out early positions before the real daily direction shows up. Many wait for that first move to settle.' },
  { n: 20, name: '48-hour coil rule', cat: 'time', text: 'Bitcoin stuck in a tight range for 48+ hours is how a violent raid gets set up. The longer the range, the bigger the spring that gets released.' },
  { n: 21, name: 'Bait candle', cat: 'trap', text: 'They create one extremely clean beautiful candle on the 15min or 1H chart to make retail think this is the real move. Once retail FOMOs in, the reversal comes. That clean candle is pure bait.' },
  { n: 22, name: "Stop sweep: a wick each way", cat: 'trap', text: "Some traders describe a long wick that takes out stops on one side, followed by a wick the other way that catches those who entered the breakout. They call it a stop sweep; it does not always follow." },
  { n: 23, name: 'The head fake', cat: 'trap', text: 'Price breaks a level cleanly, retail piles in, then within 20-40 minutes reverses violently. The cleaner the breakout looks, the faster the reversal comes.' },
  { n: 24, name: 'Silence before the scream', cat: 'trap', text: 'In the 10-15 minutes before some major raids, order flow goes quiet: the spread tightens and volume drops almost to nothing. Traders often treat that silence as a tell.' },
  { n: 25, name: 'The first move after news is often a fake', cat: 'trap', text: 'Many traders treat the first 30-45 minutes after big news as the fake move designed to trap retail, and watch for the real directional move on the second leg.' },
  { n: 26, name: 'They fade the news not follow it', cat: 'trap', text: 'Good news = short squeeze first, then dump. Bad news = long squeeze first, then pump. The sharper the headline, the more likely they do the exact opposite of what retail expects.' },
  { n: 27, name: 'The ghost cluster', cat: 'trap', text: 'A bright zone that disappears from the heatmap while price is still 1% away often means big players already took it OTC. Traders watch for exactly this: a zone vanishing before price reaches it.' },
  { n: 28, name: 'The reversal fake', cat: 'trap', text: 'Right after raiding a major pool they do one clean strong candle in the same direction to trap late FOMO traders, then immediately reverse. That final clean candle is the last trap.' },
  { n: 29, name: "The slow grind", cat: 'trap', text: "Some traders say a slow drift into a zone on small candles over several hours can end in a sudden move once patience runs out. It is an observation, not a measured pattern." },
  { n: 30, name: "Previous day high and low", cat: 'trap', text: "Many traders place stops near the previous day's high and low, so some watch those levels for fast reversals. How often they reverse has not been measured." },
  { n: 31, name: "Obvious chart levels", cat: 'psych', text: "Some traders say the more obvious a chart pattern is, the more stops sit around it and the more likely it is to be tested. Others disagree; it is not measured." },
  { n: 32, name: "After a big squeeze", cat: 'psych', text: "Some traders are careful about going long straight after a large short squeeze, because sharp moves are sometimes followed by a pullback. A pullback is not guaranteed." },
  { n: 33, name: "Move first, news after", cat: 'psych', text: "Some traders say price sometimes moves before the news that explains it. How often is not measured, and many moves come after the news." },
  { n: 34, name: "Lines everyone draws", cat: 'psych', text: "When many analysts draw the same line, some traders expect many orders to sit near it. Whether that helps or hurts a breakout has not been measured." },
  { n: 35, name: 'Crowd consensus is a warning sign', cat: 'psych', text: 'When everyone on Twitter and Reddit is extremely bullish or bearish at the same time, traders often read it as a crowded trade and a warning: a one-sided crowd is what a reversal tends to hit. Maximum consensus is often read as maximum risk.' },
  { n: 36, name: 'Scheduled buys cluster', cat: 'psych', text: 'People who buy a fixed amount on a fixed schedule often buy around the same dates. We have not measured whether that affects price.' },
  { n: 37, name: 'Large accounts can move a market', cat: 'psych', text: 'A few very large accounts can move a market more than many small ones. How large, and how many, is not something we know.' },
  { n: 38, name: 'What order flow data is', cat: 'psych', text: 'Order flow data is a record of orders and trades. Large firms use paid data feeds. We do not know what any one firm sees or does with it.' },
  { n: 39, name: "Patience", cat: 'psych', text: "Some traders say the best ones wait for the setup they want and skip most of the rest. Patience is a habit many value; it is not a proven edge." },
  { n: 40, name: "Liquidity cycles", cat: 'psych', text: "Some traders describe markets as phases where liquidity sits above price and phases where it sits below, with attention moving to the other side once one is cleared. This is a way of describing price, not a measured cycle." },
  { n: 41, name: 'The scar level', cat: 'hunt', text: "Some traders watch the level of a past long wick, since orders may sit where people were stopped out before. A reaction there is not guaranteed." },
  { n: 42, name: 'Entering ahead of the raid', cat: 'hunt', text: 'Some traders enter 0.5-1% before the liquidity zone rather than at it, so they are already riding the wave before the cascade starts. It is also a way to be early and wrong.' },
  { n: 43, name: 'The mirror raid', cat: 'hunt', text: "Some traders say a raid in one direction is often followed within 72 hours by a similar move the other way. We have not measured how often." },
  { n: 44, name: 'Three in a row is rare', cat: 'trap', text: "Some traders are sceptical of a third raid on the same side after two in a row, and watch for a change of direction. Streaks can continue." },
  { n: 45, name: 'The phantom move', cat: 'trap', text: "Some traders describe a small push that triggers a few stops and adds momentum before a larger move. It is a description, not a measured pattern." },
  { n: 46, name: "The 4-hour wick", cat: 'time', text: "Some traders give more weight to wicks on the 4-hour chart than to lower timeframes. Weight by timeframe is a habit, not a measured rule." },
  { n: 47, name: 'After a 3% rip with no pullback', cat: 'hunt', text: 'Non-stop moves over 3% are often raids, not trends. Traders watch for the moment a raid stops and the first red candle closes below the high of the touch candle: many read that as the reversal beginning.' },
  { n: 48, name: 'A volume spike needs a cause', cat: 'trap', text: 'A burst of volume can come from many things. By itself it is not proof of conviction, or of anything else.' },
  { n: 49, name: "A zone nobody reacts to", cat: 'hunt', text: "When price ignores a large zone, some traders think its liquidity was already taken elsewhere. Another explanation is that the estimate was off." },
  { n: 50, name: "Your lines are visible", cat: 'psych', text: "Some traders say stops gather at the levels everyone marks, so price may be drawn there. A chart describes past price; it does not predict." },
  { n: 51, name: 'The 3-layer filter - real vs fake liquidity', cat: 'hunt', text: 'Many traders ask every cluster to pass 3 layers: (1) Bright and tight within a 1.5-2% range. (2) Fresh: it appeared or brightened in the last 12-18 hours. (3) Price is moving aggressively toward it. When one layer fails, they treat the cluster as less reliable. It is one way to spot ghost liquidity.' },
  { n: 52, name: "Old untouched clusters", cat: 'trap', text: "Some traders are wary of a cluster that has sat untouched for two days or more, because the real orders may no longer be there. The heatmap is an estimate." },
  { n: 53, name: 'The already-touched cluster trap', cat: 'trap', text: 'A very bright cluster that price has already touched once and reversed from has a high chance of being already cleaned. Traders often expect a weaker reaction on a second touch: the fuel is gone.' },
  { n: 54, name: 'Sudden cluster with no volume = fake', cat: 'trap', text: 'A cluster that appears suddenly on the heatmap with no volume behind the move may be manufactured. Traders often look for volume to confirm the cluster appearing, and treat it with suspicion when it does not.' },
  { n: 55, name: 'The golden confirmation: all 3 aligned', cat: 'hunt', text: 'The strongest setups traders describe have all three at once: very bright, very tight range, and price moving toward it with increasing volume. When one is missing, many consider it a different, weaker setup.' },
];

export function getDailySecret(): Secret {
  const today = new Date();
  const seed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  return SECRETS[seed % SECRETS.length];
}
