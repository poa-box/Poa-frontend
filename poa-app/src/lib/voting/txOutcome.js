/** Did a handler's resolve prove its transaction landed? */
export function txConfirmed(result) {
  return result?.success === true;
}

export default txConfirmed;
