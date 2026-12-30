// Adapted from My Mind Local, (c) Ondrej Zara, MIT. See LICENSE.txt.
// Local layout, item, history and drag primitives only. No original cloud or file backends.
  // local-ru/src/html.ts
  function node(name, attrs) {
    let node11 = document.createElement(name);
    Object.assign(node11, attrs);
    return node11;
  }

  // local-ru/src/svg.ts
  var NS = "http://www.w3.org/2000/svg";
  function node2(name, attrs) {
    let node11 = document.createElementNS(NS, name);
    for (let attr in attrs) {
      node11.setAttribute(attr, attrs[attr]);
    }
    return node11;
  }
  function group() {
    return node2("g");
  }
  function foreignObject() {
    let fo = node2("foreignObject");
    fo.setAttribute("width", "1");
    fo.setAttribute("height", "1");
    return fo;
  }

  // local-ru/src/pubsub.ts
  var subscribers = /* @__PURE__ */ new Map();
  function publish(message, publisher, data) {
    let subs = subscribers.get(message) || [];
    subs.forEach((sub) => {
      if (typeof sub == "function") {
        sub(message, publisher, data);
      } else {
        sub.handleMessage(message, publisher, data);
      }
    });
  }
  function subscribe(message, subscriber) {
    if (!subscribers.has(message)) {
      subscribers.set(message, []);
    }
    let subs = subscribers.get(message) || [];
    let index2 = subs.indexOf(subscriber);
    if (index2 == -1) {
      subs.push(subscriber);
    }
  }
  function unsubscribe(message, subscriber) {
    let subs = subscribers.get(message) || [];
    let index2 = subs.indexOf(subscriber);
    if (index2 > -1) {
      subs.splice(index2, 1);
    }
  }

  // local-ru/src/history.ts
  var index = 0;
  var actions = [];
  function reset() {
    index = 0;
    actions = [];
  }
  function push(action2) {
    if (index < actions.length) {
      actions.splice(index, actions.length - index);
    }
    actions.push(action2);
    index++;
  }
  function back() {
    actions[--index].undo();
  }
  function forward() {
    actions[index++].do();
  }
  function canBack() {
    return !!index;
  }
  function canForward() {
    return index != actions.length;
  }

  // local-ru/src/action.ts
  var Action = class {
    do() {
    }
    undo() {
    }
  };
  var Multi = class extends Action {
    constructor(actions2) {
      super();
      this.actions = actions2;
    }
    do() {
      this.actions.forEach((action2) => action2.do());
    }
    undo() {
      this.actions.slice().reverse().forEach((action2) => action2.undo());
    }
  };
  var InsertNewItem = class extends Action {
    constructor(parent, index2) {
      super();
      this.parent = parent;
      this.index = index2;
      this.item = new Item();
    }
    do() {
      this.parent.collapsed = false;
      this.parent.insertChild(this.item, this.index);
      selectItem(this.item);
    }
    undo() {
      this.parent.removeChild(this.item);
      selectItem(this.parent);
    }
  };
  var AppendItem = class extends Action {
    constructor(parent, item) {
      super();
      this.parent = parent;
      this.item = item;
    }
    do() {
      this.parent.insertChild(this.item);
      selectItem(this.item);
    }
    undo() {
      this.parent.removeChild(this.item);
      selectItem(this.parent);
    }
  };
  var RemoveItem = class extends Action {
    constructor(item) {
      super();
      this.item = item;
      this.parent = item.parent;
      this.index = this.parent.children.indexOf(this.item);
    }
    do() {
      this.parent.removeChild(this.item);
      selectItem(this.parent);
    }
    undo() {
      this.parent.insertChild(this.item, this.index);
      selectItem(this.item);
    }
  };
  var MoveItem = class extends Action {
    constructor(item, newParent, newIndex, newSide = null) {
      super();
      this.item = item;
      this.newParent = newParent;
      this.newIndex = newIndex;
      this.newSide = newSide;
      this.oldParent = item.parent;
      this.oldIndex = this.oldParent.children.indexOf(item);
      this.oldSide = item.side;
    }
    do() {
      const { item, newParent, newIndex, newSide } = this;
      item.side = newSide;
      if (newIndex === void 0) {
        newParent.insertChild(item);
      } else {
        newParent.insertChild(item, newIndex);
      }
      selectItem(item);
    }
    undo() {
      const { item, oldSide, oldIndex, oldParent, newParent } = this;
      item.side = oldSide;
      oldParent.insertChild(item, oldIndex);
      selectItem(newParent);
    }
  };
  var Swap = class extends Action {
    constructor(item, diff) {
      super();
      this.item = item;
      this.parent = item.parent;
      let children = this.parent.children;
      let sibling = this.parent.resolvedLayout.pickSibling(item, diff);
      this.sourceIndex = children.indexOf(item);
      this.targetIndex = children.indexOf(sibling);
    }
    do() {
      this.parent.insertChild(this.item, this.targetIndex);
    }
    undo() {
      this.parent.insertChild(this.item, this.sourceIndex);
    }
  };
  var SetLayout = class extends Action {
    constructor(item, layout) {
      super();
      this.item = item;
      this.layout = layout;
      this.oldLayout = item.layout;
    }
    do() {
      this.item.layout = this.layout;
    }
    undo() {
      this.item.layout = this.oldLayout;
    }
  };
  var SetShape = class extends Action {
    constructor(item, shape) {
      super();
      this.item = item;
      this.shape = shape;
      this.oldShape = item.shape;
    }
    do() {
      this.item.shape = this.shape;
    }
    undo() {
      this.item.shape = this.oldShape;
    }
  };
  var SetColor = class extends Action {
    constructor(item, color) {
      super();
      this.item = item;
      this.color = color;
      this.oldColor = item.color;
    }
    do() {
      this.item.color = this.color;
    }
    undo() {
      this.item.color = this.oldColor;
    }
  };
  var SetTextColor = class extends Action {
    constructor(item, textColor) {
      super();
      this.item = item;
      this.textColor = textColor;
      this.oldTextColor = item.textColor;
    }
    do() {
      this.item.textColor = this.textColor;
    }
    undo() {
      this.item.textColor = this.oldTextColor;
    }
  };
  var SetText = class extends Action {
    constructor(item, text) {
      super();
      this.item = item;
      this.text = text;
      this.oldText = item.text;
      this.oldValue = item.value;
    }
    do() {
      this.item.text = this.text;

    }
    undo() {
      this.item.text = this.oldText;
      this.item.value = this.oldValue;
    }
  };
  var SetValue = class extends Action {
    constructor(item, value) {
      super();
      this.item = item;
      this.value = value;
      this.oldValue = item.value;
    }
    do() {
      this.item.value = this.value;
    }
    undo() {
      this.item.value = this.oldValue;
    }
  };
  var SetStatus = class extends Action {
    constructor(item, status) {
      super();
      this.item = item;
      this.status = status;
      this.oldStatus = item.status;
    }
    do() {
      this.item.status = this.status;
    }
    undo() {
      this.item.status = this.oldStatus;
    }
  };
  var SetIcon = class extends Action {
    constructor(item, icon) {
      super();
      this.item = item;
      this.icon = icon;
      this.oldIcon = item.icon;
    }
    do() {
      this.item.icon = this.icon;
    }
    undo() {
      this.item.icon = this.oldIcon;
    }
  };
  var SetSide = class extends Action {
    constructor(item, side) {
      super();
      this.item = item;
      this.side = side;
      this.oldSide = item.side;
    }
    do() {
      this.item.side = this.side;
      this.item.update({ children: true });
    }
    undo() {
      this.item.side = this.oldSide;
      this.item.update({ children: true });
    }
  };

  // local-ru/src/layout/layout.ts
  var OPPOSITE = {
    left: "right",
    right: "left",
    top: "bottom",
    bottom: "top"
  };
  var Layout = class {
    constructor(id, label, childDirection = "right") {
      this.id = id;
      this.label = label;
      this.childDirection = childDirection;
      this.SPACING_CHILD = 18;
      repo2.set(this.id, this);
    }
    get option() {
      return new Option(this.label, this.id);
    }
    /**
     * @param child Child node (its parent uses this layout)
     */
    getChildDirection(_child) {
      return this.childDirection;
    }
    computeAlignment(item) {
      let direction = item.isRoot ? this.childDirection : item.parent.resolvedLayout.getChildDirection(item);
      if (direction == "left") {
        return "right";
      }
      return "left";
    }
    pick(item, dir) {
      if (!item.collapsed) {
        var children = item.children;
        for (var i = 0; i < children.length; i++) {
          var child = children[i];
          if (this.getChildDirection(child) == dir) {
            return child;
          }
        }
      }
      if (item.isRoot) {
        return item;
      }
      let childItem = item;
      var parentLayout = childItem.parent.resolvedLayout;
      var thisChildDirection = parentLayout.getChildDirection(item);
      if (thisChildDirection == dir) {
        return childItem;
      } else if (thisChildDirection == OPPOSITE[dir]) {
        return childItem.parent;
      } else {
        return parentLayout.pickSibling(childItem, dir == "left" || dir == "top" ? -1 : 1);
      }
    }
    pickSibling(item, dir) {
      if (item.isRoot) {
        return item;
      }
      var children = item.parent.children;
      var index2 = children.indexOf(item);
      index2 += dir;
      index2 = (index2 + children.length) % children.length;
      return children[index2];
    }
    positionToggle(item, point) {
      item.dom.toggle.setAttribute("transform", `translate(${point.map(Math.round)})`);
    }
    getChildAnchor(item, side) {
      let { position, contentPosition, contentSize } = item;
      if (side == "left" || side == "right") {
        var pos = position[0] + contentPosition[0];
        if (side == "left") {
          pos += contentSize[0];
        }
      } else {
        var pos = position[1] + contentPosition[1];
        if (side == "top") {
          pos += contentSize[1];
        }
      }
      return pos;
    }
    computeChildrenBBox(children, childIndex) {
      let bbox = [0, 0];
      var rankIndex = (childIndex + 1) % 2;
      children.forEach((child) => {
        const { size } = child;
        bbox[rankIndex] = Math.max(bbox[rankIndex], size[rankIndex]);
        bbox[childIndex] += size[childIndex];
      });
      if (children.length > 1) {
        bbox[childIndex] += this.SPACING_CHILD * (children.length - 1);
      }
      return bbox;
    }
  };
  var repo2 = /* @__PURE__ */ new Map();

  // local-ru/src/layout/graph.ts
  var SPACING_RANK = 48;
  var R = SPACING_RANK / 2;
  var GraphLayout = class extends Layout {
    update(item) {
      let totalHeight = this.layoutItem(item, this.childDirection);
      if (this.childDirection == "left" || this.childDirection == "right") {
        this.drawLinesHorizontal(item, this.childDirection);
      } else {
        this.drawLinesVertical(item, this.childDirection, totalHeight);
      }
    }
    /**
     * Generic graph child layout routine. Updates item's orthogonal size according to the sum of its children.
     */
    layoutItem(item, rankDirection) {
      const { contentSize, children } = item;
      let rankIndex = rankDirection == "left" || rankDirection == "right" ? 0 : 1;
      let childIndex = (rankIndex + 1) % 2;
      let rankSize = contentSize[rankIndex];
      let childSize = contentSize[childIndex];
      if (!item.collapsed && children.length > 0) {
        let bbox = this.computeChildrenBBox(children, childIndex);
        rankSize += bbox[rankIndex] + SPACING_RANK;
        childSize = Math.max(childSize, bbox[childIndex]);
        let offset = [0, 0];
        if (rankDirection == "right") {
          offset[0] = contentSize[0] + SPACING_RANK;
        }
        if (rankDirection == "bottom") {
          offset[1] = contentSize[1] + SPACING_RANK;
        }
        offset[childIndex] = Math.round((childSize - bbox[childIndex]) / 2);
        this.layoutChildren(children, rankDirection, offset, bbox);
      }
      let labelPos = 0;
      if (rankDirection == "left") {
        labelPos = rankSize - contentSize[0];
      }
      if (rankDirection == "top") {
        labelPos = rankSize - contentSize[1];
      }
      let contentPosition = [Math.round((childSize - contentSize[childIndex]) / 2), labelPos];
      if (rankIndex == 0) {
        contentPosition = contentPosition.reverse();
      }
      item.contentPosition = contentPosition;
      return rankIndex == 0 ? childSize : rankSize;
    }
    layoutChildren(children, rankDirection, offset, bbox) {
      var rankIndex = rankDirection == "left" || rankDirection == "right" ? 0 : 1;
      var childIndex = (rankIndex + 1) % 2;
      children.forEach((child) => {
        const { size } = child;
        if (rankDirection == "left") {
          offset[0] = bbox[0] - size[0];
        }
        if (rankDirection == "top") {
          offset[1] = bbox[1] - size[1];
        }
        child.position = offset;
        offset[childIndex] += size[childIndex] + this.SPACING_CHILD;
      });
      return bbox;
    }
    drawLinesHorizontal(item, side) {
      const { contentPosition, contentSize, resolvedShape, resolvedColor, children, dom } = item;
      if (children.length == 0) {
        return;
      }
      const dirModifier = side == "right" ? 1 : -1;
      let itemAnchor = [
        contentPosition[0] + (side == "right" ? contentSize[0] : 0) + dirModifier * 0.5,
        resolvedShape.getVerticalAnchor(item)
      ];
      let cross = [
        itemAnchor[0] + dirModifier * R,
        itemAnchor[1]
      ];
      this.positionToggle(item, cross);
      if (item.collapsed) {
        return;
      }
      let d = [];
      if (children.length == 1) {
        var child = children[0];
        const { position, resolvedShape: resolvedShape2 } = child;
        let childAnchor = [
          this.getChildAnchor(child, side),
          resolvedShape2.getVerticalAnchor(child) + position[1]
        ];
        let midX = (itemAnchor[0] + childAnchor[0]) / 2;
        d.push(
          `M ${itemAnchor}`,
          `C ${[midX, itemAnchor[1]]} ${[midX, childAnchor[1]]} ${childAnchor}`
        );
        let path2 = node2("path", { d: d.join(" "), stroke: resolvedColor, fill: "none" });
        dom.connectors.append(path2);
        return;
      }
      d.push(`M ${itemAnchor}`, `L ${cross}`);
      const firstChild = children[0];
      const lastChild = children[children.length - 1];
      const cornerEndX = cross[0] + dirModifier * R;
      const sweep = dirModifier > 0 ? 0 : 1;
      let firstAnchor = [
        this.getChildAnchor(firstChild, side),
        firstChild.resolvedShape.getVerticalAnchor(firstChild) + firstChild.position[1]
      ];
      let lastAnchor = [
        this.getChildAnchor(lastChild, side),
        lastChild.resolvedShape.getVerticalAnchor(lastChild) + lastChild.position[1]
      ];
      d.push(
        `M ${firstAnchor}`,
        `L ${cornerEndX} ${firstAnchor[1]}`,
        `A ${R} ${R} 0 0 ${sweep} ${cross[0]} ${firstAnchor[1] + R}`,
        `L ${cross[0]} ${lastAnchor[1] - R}`,
        `A ${R} ${R} 0 0 ${sweep} ${cornerEndX} ${lastAnchor[1]}`,
        `L ${lastAnchor}`
      );
      for (let i = 1; i < children.length - 1; i++) {
        const c = children[i];
        const y = c.resolvedShape.getVerticalAnchor(c) + c.position[1];
        let lineStart = [cross[0], y];
        let childAnchor = [this.getChildAnchor(c, side), y];
        d.push(`M ${lineStart}`, `L ${childAnchor}`);
      }
      let path = node2("path", { d: d.join(" "), stroke: resolvedColor, fill: "none" });
      dom.connectors.append(path);
    }
    drawLinesVertical(item, side, totalHeight) {
      const { contentSize, resolvedShape, resolvedColor, children, dom } = item;
      if (children.length == 0) {
        return;
      }
      const dirModifier = side == "bottom" ? 1 : -1;
      let itemAnchor = [
        resolvedShape.getHorizontalAnchor(item),
        side == "bottom" ? resolvedShape.getVerticalAnchor(item) : totalHeight - contentSize[1]
      ];
      let cross = [
        itemAnchor[0],
        (side == "bottom" ? contentSize[1] : itemAnchor[1]) + (R * dirModifier + 0.5)
      ];
      this.positionToggle(item, cross);
      if (item.collapsed) {
        return;
      }
      let d = [];
      d.push(`M ${itemAnchor}`, `L ${cross}`);
      if (children.length == 1) {
        let child = children[0];
        let childAnchor = [cross[0], this.getChildAnchor(child, side)];
        d.push(`M ${cross}`, `L ${childAnchor}`);
        let path2 = node2("path", { d: d.join(" "), stroke: resolvedColor, fill: "none" });
        dom.connectors.append(path2);
        return;
      }
      const firstChild = children[0];
      const lastChild = children[children.length - 1];
      const cornerEndY = cross[1] + dirModifier * R;
      const sweep = dirModifier > 0 ? 1 : 0;
      let firstAnchor = [
        firstChild.resolvedShape.getHorizontalAnchor(firstChild) + firstChild.position[0],
        this.getChildAnchor(firstChild, side)
      ];
      let lastAnchor = [
        lastChild.resolvedShape.getHorizontalAnchor(lastChild) + lastChild.position[0],
        this.getChildAnchor(lastChild, side)
      ];
      d.push(
        `M ${firstAnchor}`,
        `L ${firstAnchor[0]} ${cornerEndY}`,
        `A ${R} ${R} 0 0 ${sweep} ${firstAnchor[0] + R} ${cross[1]}`,
        `L ${lastAnchor[0] - R} ${cross[1]}`,
        `A ${R} ${R} 0 0 ${sweep} ${lastAnchor[0]} ${cornerEndY}`,
        `L ${lastAnchor}`
      );
      for (var i = 1; i < children.length - 1; i++) {
        const c = children[i];
        const x = c.resolvedShape.getHorizontalAnchor(c) + c.position[0];
        let lineStart = [x, cross[1]];
        let childAnchor = [x, this.getChildAnchor(c, side)];
        d.push(`M ${lineStart}`, `L ${childAnchor}`);
      }
      let path = node2("path", { d: d.join(" "), stroke: resolvedColor, fill: "none" });
      dom.connectors.append(path);
    }
  };
  new GraphLayout("graph-bottom", "\u0412\u043D\u0438\u0437", "bottom");
  new GraphLayout("graph-top", "\u0412\u0432\u0435\u0440\u0445", "top");
  new GraphLayout("graph-left", "\u0412\u043B\u0435\u0432\u043E", "left");
  new GraphLayout("graph-right", "\u0412\u043F\u0440\u0430\u0432\u043E", "right");

  // local-ru/src/layout/tree.ts
  var SPACING_RANK2 = 42;
  var R2 = SPACING_RANK2 / 4;
  var LINE_OFFSET = SPACING_RANK2 / 2;
  var TreeLayout = class extends Layout {
    update(item) {
      let totalWidth = this.layoutItem(item, this.childDirection);
      this.drawLines(item, this.childDirection, totalWidth);
    }
    layoutItem(item, rankDirection) {
      const { contentSize, children } = item;
      let rankSize = contentSize[0];
      if (!item.collapsed && children.length > 0) {
        let bbox = this.computeChildrenBBox(children, 1);
        rankSize = Math.max(rankSize, bbox[0] + SPACING_RANK2);
        let offset = [SPACING_RANK2, contentSize[1] + this.SPACING_CHILD];
        if (rankDirection == "left") {
          offset[0] = rankSize - bbox[0] - SPACING_RANK2;
        }
        this.layoutChildren(children, rankDirection, offset, bbox);
      }
      let labelPos = 0;
      if (rankDirection == "left") {
        labelPos = rankSize - contentSize[0];
      }
      item.contentPosition = [labelPos, 0];
      return rankSize;
    }
    layoutChildren(children, rankDirection, offset, bbox) {
      children.forEach((child) => {
        const { size } = child;
        let left = offset[0];
        if (rankDirection == "left") {
          left += bbox[0] - size[0];
        }
        child.position = [left, offset[1]];
        offset[1] += size[1] + this.SPACING_CHILD;
      });
    }
    drawLines(item, direction, totalWidth) {
      const { resolvedShape, resolvedColor, children, dom } = item;
      const dirModifier = direction == "right" ? 1 : -1;
      const lineX = (direction == "left" ? totalWidth - LINE_OFFSET : LINE_OFFSET) + 0.5;
      const toggleDistance = TOGGLE_SIZE + 2;
      let pointAnchor = [
        lineX,
        resolvedShape.getVerticalAnchor(item)
      ];
      this.positionToggle(item, [pointAnchor[0], pointAnchor[1] + toggleDistance]);
      if (children.length == 0 || item.collapsed) {
        return;
      }
      let lastChild = children[children.length - 1];
      let lineEnd = [
        lineX,
        lastChild.resolvedShape.getVerticalAnchor(lastChild) + lastChild.position[1] - R2
      ];
      let d = [`M ${pointAnchor}`, `L ${lineEnd}`];
      let sweep = dirModifier > 0 ? 0 : 1;
      children.forEach((child) => {
        const { resolvedShape: resolvedShape2, position } = child;
        const y = resolvedShape2.getVerticalAnchor(child) + position[1];
        d.push(
          `M ${lineX} ${y - R2}`,
          `A ${R2} ${R2} 0 0 ${sweep} ${lineX + dirModifier * R2} ${y}`,
          `L ${this.getChildAnchor(child, direction)} ${y}`
        );
      });
      let path = node2("path", { d: d.join(" "), stroke: resolvedColor, fill: "none" });
      dom.connectors.append(path);
    }
  };
  new TreeLayout("tree-left", "\u0412\u043B\u0435\u0432\u043E", "left");
  new TreeLayout("tree-right", "\u0412\u043F\u0440\u0430\u0432\u043E", "right");

  // local-ru/src/layout/map.ts
  var MapLayout = class extends GraphLayout {
    constructor() {
      super(...arguments);
      this.LINE_THICKNESS = 3;
    }
    update(item) {
      if (item.isRoot) {
        this.layoutRoot(item);
      } else {
        var side = this.getChildDirection(item);
        repo2.get(`graph-${side}`).update(item);
      }
    }
    getChildDirection(child) {
      while (!child.parent.isRoot) {
        child = child.parent;
      }
      let side = child.side;
      if (side) {
        return side;
      }
      let counts = { left: 0, right: 0 };
      child.parent.children.forEach((sibling) => {
        let side2 = sibling.side;
        if (!side2) {
          side2 = counts.right > counts.left ? "left" : "right";
          sibling.side = side2;
        }
        counts[side2]++;
      });
      return child.side;
    }
    pickSibling(item, dir) {
      if (item.isRoot) {
        return item;
      }
      const parent = item.parent;
      var children = parent.children;
      if (parent.isRoot) {
        var side = this.getChildDirection(item);
        children = children.filter((child) => this.getChildDirection(child) == side);
      }
      var index2 = children.indexOf(item);
      index2 += dir;
      index2 = (index2 + children.length) % children.length;
      return children[index2];
    }
    layoutRoot(item) {
      const { children, contentSize } = item;
      let childrenLeft = [];
      let childrenRight = [];
      let contentPosition = [0, 0];
      children.forEach((child) => {
        var side = this.getChildDirection(child);
        if (side == "left") {
          childrenLeft.push(child);
        } else {
          childrenRight.push(child);
        }
      });
      let bboxLeft = this.computeChildrenBBox(childrenLeft, 1);
      let bboxRight = this.computeChildrenBBox(childrenRight, 1);
      let height = Math.max(bboxLeft[1], bboxRight[1], contentSize[1]);
      let left = 0;
      this.layoutChildren(childrenLeft, "left", [left, Math.round((height - bboxLeft[1]) / 2)], bboxLeft);
      left += bboxLeft[0];
      if (childrenLeft.length) {
        left += SPACING_RANK;
      }
      contentPosition[0] = left;
      left += contentSize[0];
      if (childrenRight.length) {
        left += SPACING_RANK;
      }
      this.layoutChildren(childrenRight, "right", [left, Math.round((height - bboxRight[1]) / 2)], bboxRight);
      left += bboxRight[0];
      contentPosition[1] = Math.round((height - contentSize[1]) / 2);
      item.contentPosition = contentPosition;
      this.drawRootConnectors(item, "left", childrenLeft);
      this.drawRootConnectors(item, "right", childrenRight);
    }
    drawRootConnectors(item, direction, children) {
      if (children.length == 0 || item.collapsed) {
        return;
      }
      const { contentSize, contentPosition, resolvedShape, dom } = item;
      let x1 = contentPosition[0] + (direction === "right" ? contentSize[0] - 3 : 3);
      let y1 = resolvedShape.getVerticalAnchor(item);

      let paths = children.map((child) => {
        const { resolvedColor, resolvedShape: resolvedShape2, position } = child;
        let x2 = this.getChildAnchor(child, direction);
        let y2 = resolvedShape2.getVerticalAnchor(child) + position[1];
        const mid = (x1 + x2) / 2;
        const attrs = { d: `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`, fill: "none", stroke: resolvedColor };
        return node2("path", attrs);
      });
      dom.connectors.append(...paths);
    }
  };
  new MapLayout("map", "\u0418\u043D\u0442\u0435\u043B\u043B\u0435\u043A\u0442-\u043A\u0430\u0440\u0442\u0430");

  // local-ru/src/shape/shape.ts
  var VERTICAL_OFFSET = 0.5;
  var Shape = class {
    constructor(id, label) {
      this.id = id;
      this.label = label;
      repo3.set(this.id, this);
    }
    get option() {
      return new Option(this.label, this.id);
    }
    update(item) {
      item.dom.content.style.setProperty("--branch",item.resolvedColor);
    }
    getHorizontalAnchor(item) {
      const { contentPosition, contentSize } = item;
      return Math.round(contentPosition[0] + contentSize[0] / 2) + 0.5;
    }
    getVerticalAnchor(item) {
      const { contentPosition, contentSize } = item;
      return contentPosition[1] + Math.round(contentSize[1] * VERTICAL_OFFSET) + 0.5;
    }
  };
  var repo3 = /* @__PURE__ */ new Map();

  // local-ru/src/shape/box.ts
  var Box = class extends Shape {
    constructor() {
      super("box", "\u041F\u0440\u044F\u043C\u043E\u0443\u0433\u043E\u043B\u044C\u043D\u0438\u043A");
    }
  };
  new Box();

  // local-ru/src/shape/ellipse.ts
  var Ellipse = class extends Shape {
    constructor() {
      super("ellipse", "\u041E\u0432\u0430\u043B");
    }
  };
  new Ellipse();

  // local-ru/src/shape/underline.ts
  var VERTICAL_OFFSET2 = -4;
  var Underline = class extends Shape {
    constructor() {
      super("underline", "\u041F\u043E\u0434\u0447\u0451\u0440\u043A\u0438\u0432\u0430\u043D\u0438\u0435");
    }
    update(item) {
      super.update(item);
    }
    getVerticalAnchor(item) {
      return super.getVerticalAnchor(item);
    }
  };
  new Underline();

  // local-ru/src/item.ts
  var TOGGLE_SIZE = 8;
  var UPDATE_OPTIONS = {
    parent: true,
    children: false
  };
  var Item = class _Item {
    constructor() {
      this._id = generateId();
      this._parent = null;
      this._collapsed = false;
      this._icon = "";
      this._notes = "";
      this._color = "";
      this._textColor = "";
      this._value = null;
      this._status = null;
      this._side = null;
      // side preference
      this._shape = null;
      this._layout = null;
      this.originalText = "";
      this.dom = {
        node: group(),
        connectors: group(),
        content: node("div"),
        notes: node("div"),
        status: node("span"),
        icon: node("span"),
        value: node("span"),
        text: node("div"),
        toggle: buildToggle()
      };
      this.children = [];
      const { dom } = this;
      dom.node.classList.add("item");
      dom.content.classList.add("content");
      dom.notes.classList.add("notes");
      dom.status.classList.add("status");
      dom.icon.classList.add("icon");
      dom.value.classList.add("value");
      dom.text.classList.add("text");
      dom.icon.classList.add("icon");
      this.notes = "";
      let fo = foreignObject();
      dom.node.append(dom.connectors, fo);
      fo.append(dom.content);
      dom.content.append(dom.status, dom.value, dom.icon, dom.text, dom.notes);
      dom.toggle.addEventListener("click", (_) => {
        this.collapsed = !this.collapsed;
        selectItem(this);
      });
      this.updateToggle();
    }
    static fromJSON(data) {
      return new this().fromJSON(data);
    }
    get id() {
      return this._id;
    }
    get parent() {
      return this._parent;
    }
    set parent(parent) {
      this._parent = parent;
      this.update({ children: true });
    }
    get size() {
      const bbox = this.dom.node.getBBox();
      return [bbox.width, bbox.height];
    }
    get position() {
      const { node: node11 } = this.dom;
      const transform = node11.getAttribute("transform");
      return transform.match(/\d+/g).map(Number);
    }
    set position(position) {
      const { node: node11 } = this.dom;
      const transform = `translate(${position.join(" ")})`;
      node11.setAttribute("transform", transform);
    }
    get contentSize() {
      const { content } = this.dom;
      const fo = content.parentNode;
      return [fo.getAttribute("width"), fo.getAttribute("height")].map(Number);
    }
    get contentPosition() {
      const { content } = this.dom;
      const fo = content.parentNode;
      return [fo.getAttribute("x"), fo.getAttribute("y")].map(Number);
    }
    set contentPosition(position) {
      const { content } = this.dom;
      const fo = content.parentNode;
      fo.setAttribute("x", String(position[0]));
      fo.setAttribute("y", String(position[1]));
    }
    toJSON() {
      let data = {
        id: this.id,
        text: this.text,
        notes: this.notes
      };
      if (this._side) {
        data.side = this._side;
      }
      if (this._color) {
        data.color = this._color;
      }
      if (this._textColor) {
        data.textColor = this._textColor;
      }
      if (this._icon) {
        data.icon = this._icon;
      }
      if (this._value !== null) {
        data.value = this._value;
      }
      if (this._status !== null) {
        data.status = this._status;
      }
      if (this._layout) {
        data.layout = this._layout.id;
      }
      if (this._shape) {
        data.shape = this._shape.id;
      }
      if (this._collapsed) {
        data.collapsed = true;
      }
      if (this.children.length) {
        data.children = this.children.map((child) => child.toJSON());
      }
      return data;
    }
    /**
     * Only when creating a new item. To merge existing items, use .mergeWith().
     */
    fromJSON(data) {
      this.text = data.text;
      if (data.id) {
        this._id = data.id;
      }
      if (data.notes) {
        this.notes = data.notes;
      }
      if (data.side) {
        this._side = data.side;
      }
      if (data.color) {
        this._color = data.color;
      }
      if (data.textColor) {
        this._textColor = data.textColor;
      }
      if (data.icon) {
        this._icon = data.icon;
      }
      if (data.value !== void 0) {
        this._value = data.value;
      }
      if (data.status !== void 0) {
        if (data.status == "yes") {
          this._status = true;
        } else if (data.status == "no") {
          this._status = false;
        } else {
          this._status = data.status;
        }
      }
      if (data.collapsed) {
        this.collapsed = !!data.collapsed;
      }
      if (data.layout) {
        this._layout = repo2.get(data.layout);
      }
      if (data.shape) {
        this.shape = repo3.get(data.shape);
      }
      (data.children || []).forEach((child) => {
        this.insertChild(_Item.fromJSON(child));
      });
      return this;
    }
    select() {
      this.dom.node.classList.add("current");
      publish("item-select", this);
    }
    deselect() {
      this.dom.node.classList.remove("current");
    }
    /*
     * This item changed in some way (typically one of its attributes has been changed).
     * We need to re-render its immediate DOM and also prehaps recurse upwards/downwards.
     *
     * Nothing happens if not part of a map (or the map is not visible).
     */
    update(options = {}) {
      options = Object.assign({}, UPDATE_OPTIONS, options);
      const { map, children, parent } = this;
      if (!map || !map.isVisible) {
        return;
      }
      if (options.children) {
        let childUpdateOptions = { parent: false, children: true };
        children.forEach((child) => child.update(childUpdateOptions));
      }
      decorate(this);
      publish("item-change", this);
      this.updateStatus();
      this.updateIcon();
      this.updateValue();
      const { resolvedLayout, resolvedShape, dom } = this;
      const { content, node: node11, connectors } = dom;
      dom.text.style.color = this.isRoot ? "" : this.resolvedTextColor;
      node11.dataset.shape = resolvedShape.id;
      node11.dataset.align = resolvedLayout.computeAlignment(this);
      let fo = content.parentNode;
      let size = [
        Math.max(content.offsetWidth, content.scrollWidth),
        Math.max(content.offsetHeight, content.scrollHeight)
      ];
      fo.setAttribute("width", String(size[0]));
      fo.setAttribute("height", String(size[1]));
      connectors.innerHTML = "";
      resolvedLayout.update(this);
      resolvedShape.update(this);
      if (options.parent && parent) {
        parent.update({ children: false });
      }
    }
    get text() {
      return encoded(this.dom.text.textContent);
    }
    set text(text) {
      this.dom.text.textContent = plain(text);
      this.update();
    }
    get notes() {
      return this._notes;
    }
    set notes(notes) {
      this._notes = notes;
      this.dom.notes.hidden = !notes;
    }
    get collapsed() {
      return this._collapsed;
    }
    set collapsed(collapsed) {
      this._collapsed = collapsed;
      this.updateToggle();
      let children = !collapsed;
      this.update({ children });
    }
    get value() {
      return this._value;
    }
    set value(value) {
      this._value = value;
      this.update();
    }
    get resolvedValue() {
      const value = this._value;
      if (typeof value == "number") {
        return value;
      }
      let childValues = this.children.map((child) => child.resolvedValue);
      switch (value) {
        case "max":
          return Math.max(...childValues);
          break;
        case "min":
          return Math.min(...childValues);
          break;
        case "sum":
          return childValues.reduce((prev, cur) => prev + cur, 0);
          break;
        case "avg":
          var sum = childValues.reduce((prev, cur) => prev + cur, 0);
          return childValues.length ? sum / childValues.length : 0;
          break;
        default:
          return 0;
          break;
      }
    }
    get status() {
      return this._status;
    }
    set status(status) {
      this._status = status;
      this.update();
    }
    get resolvedStatus() {
      let status = this._status;
      if (status == "computed") {
        return this.children.every((child) => {
          return child.resolvedStatus !== false;
        });
      } else {
        return status;
      }
    }
    get icon() {
      return this._icon;
    }
    set icon(icon) {
      this._icon = icon;
      this.update();
    }
    get side() {
      return this._side;
    }
    set side(side) {
      this._side = side;
    }
    get color() {
      return this._color;
    }
    set color(color) {
      this._color = color;
      this.update({ children: true });
    }
    get resolvedColor() {
      if (this._color) {
        return this._color;
      }
      const { parent } = this;
      if (parent instanceof _Item) {
        if (parent.isRoot) return palette[parent.children.indexOf(this) % palette.length];
        return parent.resolvedColor;
      }
      return COLOR;
    }
    get textColor() {
      return this._textColor;
    }
    set textColor(textColor) {
      this._textColor = textColor;
      this.update({ children: true });
    }
    get resolvedTextColor() {
      if (this._textColor) {
        return this._textColor;
      }
      const { parent } = this;
      if (parent instanceof _Item) {
        return parent.resolvedTextColor;
      }
      return "";
    }
    get layout() {
      return this._layout;
    }
    set layout(layout) {
      this._layout = layout;
      this.update({ children: true });
    }
    get resolvedLayout() {
      if (this._layout) {
        return this._layout;
      }
      const { parent } = this;
      if (!(parent instanceof _Item)) {
        throw new Error("\u041D\u0435\u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0438\u0442\u044C \u0440\u0430\u0441\u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0442\u0435\u043C\u044B, \u043A\u043E\u0442\u043E\u0440\u0430\u044F \u043D\u0435 \u0441\u0432\u044F\u0437\u0430\u043D\u0430 \u0441 \u043A\u0430\u0440\u0442\u043E\u0439.");
      }
      return parent.resolvedLayout;
    }
    get shape() {
      return this._shape;
    }
    set shape(shape) {
      this._shape = shape;
      this.update();
    }
    get resolvedShape() {
      if (this._shape) {
        return this._shape;
      }
      let depth = 0;
      let node11 = this;
      while (!node11.isRoot) {
        depth++;
        node11 = node11.parent;
      }
      switch (depth) {
        case 0:
          return repo3.get("ellipse");
        case 1:
          return repo3.get("box");
        default:
          return repo3.get("box");
      }
    }
    get map() {
      let item = this.parent;
      while (item) {
        if (item instanceof Map2) {
          return item;
        }
        item = item.parent;
      }
      return null;
    }
    get isRoot() {
      return this.parent instanceof Map2;
    }
    insertChild(child, index2) {
      if (!child) {
        child = new _Item();
      } else if (child.parent && child.parent instanceof _Item) {
        child.parent.removeChild(child);
      }
      if (!this.children.length) {
        this.dom.node.appendChild(this.dom.toggle);
      }
      if (index2 === void 0) {
        index2 = this.children.length;
      }
      var next = null;
      if (index2 < this.children.length) {
        next = this.children[index2].dom.node;
      }
      this.dom.node.insertBefore(child.dom.node, next);
      this.children.splice(index2, 0, child);
      child.parent = this;
    }
    removeChild(child) {
      var index2 = this.children.indexOf(child);
      this.children.splice(index2, 1);
      child.dom.node.remove();
      child.parent = null;
      !this.children.length && this.dom.toggle.remove();
      this.update();
    }
    startEditing() {
      this.originalText = this.text;
      this.dom.text.contentEditable = "plaintext-only";
      this.dom.text.focus();

      this.dom.text.addEventListener("input", this);
      this.dom.text.addEventListener("keydown", this);
      this.dom.text.addEventListener("blur", this);
    }
    stopEditing() {
      this.dom.text.removeEventListener("input", this);
      this.dom.text.removeEventListener("keydown", this);
      this.dom.text.removeEventListener("blur", this);
      this.dom.text.blur();
      this.dom.text.contentEditable = "false";
      let result = this.text;
      this.dom.text.textContent = plain(this.originalText);
      this.originalText = "";
      this.update();
      return result;
    }
    handleEvent(e) {
      switch (e.type) {
        case "input":
          this.update();
          this.map.ensureItemVisibility(this);
          break;
        case "keydown":
          if (e.code == "Tab") {
            e.preventDefault();
          }
          break;
        case "blur":
          commit();
          break;
      }
    }
    updateStatus() {
      const { resolvedStatus, dom } = this;
      dom.status.className = "status";
      dom.status.hidden = false;
      const computed = this.status==='computed';
      dom.status.classList.toggle('computed',computed);
      dom.status.title = (computed?'По дочерним темам · ':'')+(resolvedStatus?'Готово':'Не готово');
      switch (resolvedStatus) {
        case true:
          dom.status.classList.add("yes");
          break;
        case false:
          dom.status.classList.add("no");
          break;
        default:
          dom.status.hidden = true;
          break;
      }
    }
    updateIcon() {
      var icon = this._icon;
      this.dom.icon.className = "icon";
      this.dom.icon.hidden = !icon;
      if (icon) {
        this.dom.icon.classList.add("fa");
        if (/^fa-[a-z0-9-]+$/.test(icon)) this.dom.icon.classList.add(icon);
      }
    }
    updateValue() {
      const { dom, _value } = this;
      if (_value === null) {
        dom.value.hidden = true;
        return;
      }
      dom.value.hidden = false;
      if (typeof _value == "number") {
        dom.value.textContent = String(_value).replace(".", ",");
      } else {
        let resolved = this.resolvedValue;
        dom.value.textContent = Number.isFinite(resolved) ? String(Math.round(resolved) == resolved ? resolved : resolved.toFixed(3)).replace(".", ",") : "\u2014";
      }
    }
    updateToggle() {
      const { node: node11, toggle: toggle4 } = this.dom;
      node11.classList.toggle("collapsed", this._collapsed);
      toggle4.querySelector("path").setAttribute("d", this._collapsed ? D_PLUS : D_MINUS);
    }
  };
  function generateId() {
    let str = "";
    for (var i = 0; i < 8; i++) {
      let code = Math.floor(Math.random() * 26);
      str += String.fromCharCode("a".charCodeAt(0) + code);
    }
    return str;
  }
  var D_MINUS = `M ${-(TOGGLE_SIZE - 2)} 0 L ${TOGGLE_SIZE - 2} 0`;
  var D_PLUS = `${D_MINUS} M 0 ${-(TOGGLE_SIZE - 2)} L 0 ${TOGGLE_SIZE - 2}`;
  function buildToggle() {
    const circleAttrs = { "cx": "0", "cy": "0", "r": String(TOGGLE_SIZE) };
    let g = group();
    g.classList.add("toggle");
    g.append(node2("circle", circleAttrs), node2("path"));
    return g;
  }
  var COLOR = "#007867";
  // local-ru/src/map.ts
  var css = "";
  var UPDATE_OPTIONS2 = {
    children: true
  };
  var Map2 = class {
    constructor(options) {
      this.node = node2("svg");
      this.style = node("style");
      this.position = [0, 0];
      this.fontSize = 15;
      let resolvedOptions = Object.assign({
        root: "\u041C\u043E\u044F \u043A\u0430\u0440\u0442\u0430",
        layout: repo2.get("map")
      }, options);
      this.style.textContent = css;
      this.node.style.fontSize = `${this.fontSize}px`;
      let root = new Item();
      root.text = resolvedOptions.root;
      root.layout = resolvedOptions.layout;
      this.root = root;
    }
    static fromJSON(data) {
      return new this().fromJSON(data);
    }
    toJSON() {
      let data = {
        root: this._root.toJSON()
      };
      return data;
    }
    fromJSON(data) {
      this.root = Item.fromJSON(data.root);
      return this;
    }
    get root() {
      return this._root;
    }
    set root(root) {
      const { node: node11, style } = this;
      this._root = root;
      node11.innerHTML = "";
      node11.append(root.dom.node, style);
      root.parent = this;
    }
    adjustFontSize(diff) {
      this.fontSize = Math.max(6, Math.min(42, this.fontSize + 1.5 * diff));
      this.node.style.fontSize = `${this.fontSize}px`;
      this.update();
      this.ensureItemVisibility(currentItem);
    }
    get isVisible() {
      return !!this.node.parentNode;
    }
    update(options) {
      options = Object.assign({}, UPDATE_OPTIONS2, options);
      options.children && this._root.update({ parent: false, children: true });
      const { node: node11 } = this;
      const { size } = this._root;
      node11.setAttribute("width", String(size[0]));
      node11.setAttribute("height", String(size[1]));
    }
    show(where) {
      where.append(this.node);
      this.update();
      this.center();
      selectItem(this._root);
    }
    hide() {
      this.node.remove();
    }
    center() {
      let { size } = this._root;
      let parent = this.node.parentNode;
      let position = [
        (parent.offsetWidth - size[0]) / 2,
        (parent.offsetHeight - size[1]) / 2
      ].map(Math.round);
      this.moveTo(position);
    }
    moveBy(diff) {
      let position = this.position.map((p, i) => p + diff[i]);
      return this.moveTo(position);
    }
    getClosestItem(point) {
      let all2 = [];
      function scan(item) {
        let rect = item.dom.content.getBoundingClientRect();
        let dx = rect.left + rect.width / 2 - point[0];
        let dy = rect.top + rect.height / 2 - point[1];
        let distance = dx * dx + dy * dy;
        all2.push({ dx, dy, item, distance });
        if (!item.collapsed) {
          item.children.forEach(scan);
        }
      }
      scan(this._root);
      all2.sort((a, b) => a.distance - b.distance);
      return all2[0];
    }
    getItemFor(node11) {
      let content = node11.closest(".content");
      if (!content) {
        return;
      }
      function scanForContent(item) {
        if (item.dom.content == content) {
          return item;
        }
        for (let child of item.children) {
          let found = scanForContent(child);
          if (found) {
            return found;
          }
        }
      }
      return scanForContent(this._root);
    }
    ensureItemVisibility(item) {
      const padding = 10;
      let itemRect = item.dom.content.getBoundingClientRect();
      var parentRect = this.node.parentNode.getBoundingClientRect();
      var delta = [0, 0];
      var dx = parentRect.left - itemRect.left + padding;
      if (dx > 0) {
        delta[0] = dx;
      }
      var dx = parentRect.right - itemRect.right - padding;
      if (dx < 0) {
        delta[0] = dx;
      }
      const clearance = Math.min(innerHeight / 4, innerWidth < 430 ? 110 : 72);
      var dy = parentRect.top - itemRect.top + clearance;
      if (dy > 0) {
        delta[1] = dy;
      }
      var dy = parentRect.bottom - itemRect.bottom - Math.min(innerHeight / 4, 66);
      if (dy < 0) {
        delta[1] = dy;
      }
      if (delta[0] || delta[1]) {
        this.moveBy(delta);
      }
    }
    get name() {
      let name = this._root.text;
      return plain(name).trim();
    }
    get id() {
      return this._root.id;
    }
    pick(item, direction) {
      let candidates = [];
      var currentRect = item.dom.content.getBoundingClientRect();
      this.getPickCandidates(currentRect, this._root, direction, candidates);
      if (!candidates.length) {
        return item;
      }
      candidates.sort((a, b) => a.dist - b.dist);
      return candidates[0].item;
    }
    getPickCandidates(currentRect, item, direction, candidates) {
      if (!item.collapsed) {
        item.children.forEach((child) => {
          this.getPickCandidates(currentRect, child, direction, candidates);
        });
      }
      var node11 = item.dom.content;
      var rect = node11.getBoundingClientRect();
      if (direction == "left" || direction == "right") {
        var x1 = currentRect.left + currentRect.width / 2;
        var x2 = rect.left + rect.width / 2;
        if (direction == "left" && x2 > x1) {
          return;
        }
        if (direction == "right" && x2 < x1) {
          return;
        }
        var diff1 = currentRect.top - rect.bottom;
        var diff2 = rect.top - currentRect.bottom;
        var dist = Math.abs(x2 - x1);
      } else {
        var y1 = currentRect.top + currentRect.height / 2;
        var y2 = rect.top + rect.height / 2;
        if (direction == "top" && y2 > y1) {
          return;
        }
        if (direction == "bottom" && y2 < y1) {
          return;
        }
        var diff1 = currentRect.left - rect.right;
        var diff2 = rect.left - currentRect.right;
        var dist = Math.abs(y2 - y1);
      }
      var diff = Math.max(diff1, diff2);
      if (diff > 0) {
        return;
      }
      if (!dist || dist < diff) {
        return;
      }
      candidates.push({ item, dist });
    }
    moveTo(point) {
      this.position = point;
      this.node.style.left = `${point[0]}px`;
      this.node.style.top = `${point[1]}px`;
    }
  };
  // local-ru/src/mouse.ts
  var TOUCH_DELAY = 500;
  var SHADOW_OFFSET = 5;
  var touchContextTimeout;
  var current = {
    mode: "",
    cursor: [],
    item: null,
    ghost: null,
    ghostPosition: [],
    previousDragState: null
  };
  var port2;
  function buildGhost(item) {
    const { content } = item.dom;
    let ghost = content.cloneNode(true);
    ghost.classList.add("ghost");
    port2.append(ghost);
    let rect = content.getBoundingClientRect();
    current.ghost = ghost;
    current.ghostPosition = [rect.left, rect.top];
  }
  function moveGhost(delta) {
    let { ghostPosition } = current;
    let ghost = current.ghost;
    ghostPosition[0] += delta[0];
    ghostPosition[1] += delta[1];
    ghost.style.left = `${ghostPosition[0]}px`;
    ghost.style.top = `${ghostPosition[1]}px`;
  }
  function finishDragDrop(state) {
    visualizeDragState(null);
    const { target, result, direction } = state;
    let action2;
    switch (result) {
      case "append":
        action2 = new MoveItem(current.item, target);
        break;
      case "sibling":
        let targetChildItem = target;
        let index2 = targetChildItem.parent.children.indexOf(targetChildItem);
        let targetIndex = index2 + (direction == "right" || direction == "bottom" ? 1 : 0);
        action2 = new MoveItem(current.item, targetChildItem.parent, targetIndex, targetChildItem.side);
        break;
      default:
        return;
        break;
    }
    action(action2);
  }
  function computeDragState() {
    let rect = current.ghost.getBoundingClientRect();
    let point = [rect.left + rect.width / 2, rect.top + rect.height / 2];
    let closest = currentMap.getClosestItem(point);
    let target = closest.item;
    let state = {
      result: "",
      target,
      direction: "left"
    };
    let tmp = target;
    while (!tmp.isRoot) {
      if (tmp == current.item) {
        return state;
      }
      tmp = tmp.parent;
    }
    let itemContentSize = current.item.contentSize;
    let targetContentSize = target.contentSize;
    const w = Math.max(itemContentSize[0], targetContentSize[0]);
    const h = Math.max(itemContentSize[1], targetContentSize[1]);
    if (target.isRoot) {
      state.result = "append";
    } else if (Math.abs(closest.dx) < w && Math.abs(closest.dy) < h) {
      state.result = "append";
    } else {
      state.result = "sibling";
      let childDirection = target.parent.resolvedLayout.getChildDirection(target);
      if (childDirection == "left" || childDirection == "right") {
        state.direction = closest.dy < 0 ? "bottom" : "top";
      } else {
        state.direction = closest.dx < 0 ? "right" : "left";
      }
    }
    return state;
  }
  function visualizeDragState(state) {
    let { previousDragState } = current;
    if (previousDragState && state && previousDragState.target == state.target && previousDragState.result == state.result) {
      return;
    }
    if (previousDragState) {
      previousDragState.target.dom.content.style.boxShadow = "";
    }
    if (!state) {
      return;
    }
    let x = 0, y = 0;
    if (state.result == "sibling") {
      if (state.direction == "left") {
        x = -1;
      }
      if (state.direction == "right") {
        x = 1;
      }
      if (state.direction == "top") {
        y = -1;
      }
      if (state.direction == "bottom") {
        y = 1;
      }
    }
    let spread = x || y ? -2 : 2;
    state.target.dom.content.style.boxShadow = `${x * SHADOW_OFFSET}px ${y * SHADOW_OFFSET}px 2px ${spread}px #007867`;
    current.previousDragState = state;
  }
  function eventToPoint(e) {
    if ("touches" in e) {
      if (e.touches.length > 1) {
        return null;
      }
      return [e.touches[0].clientX, e.touches[0].clientY];
    } else {
      return [e.clientX, e.clientY];
    }
  }
  var port3 = document.querySelector("main");

  var currentMap;
  var currentItem;
  var editing = false;
  function showMap(map) {
    currentMap && currentMap.hide();
    reset();
    currentMap = map;
    currentMap.show(port3);
  }
  function action(action2) {
    push(action2);
    action2.do();
  }
  function selectItem(item) {
    if (currentItem && currentItem != item) {
      if (editing) {
        commit();
      }
      currentItem.deselect();
    }
    currentItem = item;
    currentItem.select();
    currentMap.ensureItemVisibility(currentItem);
    if (!multiSelecting) selectOnly(item);
  }
  function startEditing() {
    editing = true;
    currentItem.startEditing();
  }
  function stopEditing() {
    editing = false;
    return currentItem.stopEditing();
  }
