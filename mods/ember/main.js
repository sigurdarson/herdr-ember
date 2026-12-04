// Ember: window chrome for Herdr. One mod, several parts chosen by props.part:
// side-top, side-list, side-foot (sidebar), title, tabs (center), panel-head (right panel).
import { View, div } from "gpui-kit";
import { props } from "herdr";
import { Side } from "./side.js";
import { Bar } from "./bar.js";

export default class Ember extends View {
  init(_props, cx) {
    const part = props()?.part ?? "side-list";
    this.view = part.startsWith("side-") ? new Side(part.slice(5), cx) : new Bar(part, cx);
  }
  render(cx) {
    return this.view ? this.view.render(cx) : div();
  }
}
