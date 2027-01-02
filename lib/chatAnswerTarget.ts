/* WHERE A CHAT ANSWER GOES WHEN IT ARRIVES (code review, PM 2 Jan 2027). The answer, a question handed back and the error all belong to the
 * conversation that ASKED. The reader may have started a new chat, opened another one or deleted the asking one while the answer was on its way:
 *   'screen' - the asking conversation is still on screen and still listed: shown there, as before.
 *   'saved'  - another conversation is on screen: the answer is added to the asking one's saved copy, the screen is left alone.
 *   'drop'   - the asking conversation was deleted (or belongs to an account no longer signed in): nothing is added anywhere. */
export type AnswerTarget = 'screen' | 'saved' | 'drop';

export function chatAnswerTarget(askId: string, onScreenId: string, listedIds: readonly string[]): AnswerTarget {
  if (!listedIds.includes(askId)) return 'drop';
  return askId === onScreenId ? 'screen' : 'saved';
}
