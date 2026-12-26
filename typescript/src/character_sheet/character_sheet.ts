import { Property } from '@src/character_sheet/events/property';
import { Button } from '@src/character_sheet/events/button';
import {
  RepeatingSection,
  splitPropertyName,
  RepeatingSectionName,
} from '@src/character_sheet/repeating_section/repeating_section';
import type { Attrs, EventInfo, SimpleValue } from './sheet_worker';
import { Unsubscriber, globalBatchContext } from '@src/character_sheet/events/signal';

export class CharacterSheet {
  characterName: string;
  private buttons: Record<string, Button>;
  private properties: Record<string, Property<SimpleValue>>;
  private repeatingSections: Record<string, RepeatingSection>;
  private latestRowId: number | null = null;
  public cachedValidationResult?: any;
  public cachedInputJson?: string;
  private static signalCache: Record<
    string,
    {
      changedPropertyNames: string[];
      clickedButtonNames: string[];
      hasOpenedTrigger: boolean;
    }
  > = {};

  constructor(characterName: string) {
    this.buttons = {};
    this.characterName = characterName;
    this.properties = {};
    this.repeatingSections = {};
  }

  private getProperty(propertyName: string): Property<SimpleValue> {
    if (this.properties[propertyName] === undefined) {
      this.properties[propertyName] = new Property(propertyName);
    }

    return this.properties[propertyName];
  }

  private getButton(buttonName: string): Button {
    if (this.buttons[buttonName] === undefined) {
      this.buttons[buttonName] = new Button(buttonName);
    }

    return this.buttons[buttonName];
  }

  // Can provide the full property name or the section name
  public getRepeatingSection(propertyName: string) {
    const sectionName = propertyName.startsWith('repeating_')
      ? splitPropertyName(propertyName).sectionName
      : propertyName;
    if (this.repeatingSections[sectionName] === undefined) {
      this.repeatingSections[sectionName] = new RepeatingSection(sectionName);
    }

    return this.repeatingSections[sectionName];
  }

  public on(listenString: string, callback: (eventInfo: EventInfo) => void): Unsubscriber {
    if (!CharacterSheet.signalCache[listenString]) {
      const changedPropertyNames: string[] = [];
      const clickedButtonNames: string[] = [];
      let hasOpenedTrigger = false;

      for (const triggerName of listenString.split(' ')) {
        if (triggerName.startsWith('change:')) {
          changedPropertyNames.push(triggerName.replaceAll('change:', ''));
        } else if (triggerName.startsWith('clicked:')) {
          clickedButtonNames.push(triggerName.replaceAll('clicked:', ''));
        } else if (triggerName === 'sheet:opened') {
          hasOpenedTrigger = true;
        } else {
          // We don't currently handle anything other than changes, such as deletions
        }
      }

      CharacterSheet.signalCache[listenString] = {
        changedPropertyNames,
        clickedButtonNames,
        hasOpenedTrigger,
      };
    }

    const { changedPropertyNames, clickedButtonNames, hasOpenedTrigger } =
      CharacterSheet.signalCache[listenString];
    const unsubscribers: Unsubscriber[] = [];

    const wrapper = (_: any, eventInfo: EventInfo) => {
      callback(eventInfo);
    };

    if (hasOpenedTrigger) {
      const openedSignal = this.getButton('sheet:opened').ClickedSignal;
      unsubscribers.push(openedSignal.on(wrapper));
    }

    for (const propertyName of changedPropertyNames) {
      if (propertyName.startsWith('repeating_')) {
        // TODO: we don't handle unsubscribing from repeating sections right now
        this.getRepeatingSection(propertyName).onChange(propertyName, callback);
      } else {
        unsubscribers.push(this.getProperty(propertyName).SetSignal.on(wrapper));
      }
    }

    for (const buttonName of clickedButtonNames) {
      unsubscribers.push(this.getButton(buttonName).ClickedSignal.on(wrapper));
    }

    return () => {
      for (const unsubscriber of unsubscribers) {
        unsubscriber();
      }
    };
  }

  // In general, it's better to call `handleEverything()` early in the process
  // and don't assume that this fixes everything. Not every part of the
  // sheet worker listens for 'sheet:opened'.
  public triggerRecalculation() {
    this.clickButton('sheet:opened');
    this.setProperties({ level: this.getPropertyValue('level') });
  }

  // This is generally more convenient than `on()` when working with known properties.
  public onChange(propertyNames: string[], callback: (eventInfo: EventInfo) => void): Unsubscriber {
    return this.on(propertyNames.map((p) => `change:${p}`).join(' '), callback);
  }

  // For each repeating section of the given name, return the given property value
  public getRepeatingSectionValues(
    sectionName: RepeatingSectionName,
    propertyName: string,
  ): SimpleValue[] {
    return this.getRepeatingSection(`repeating_${sectionName}`).getValueFromAllRows(propertyName);
  }

  public getAllRepeatingSectionNames(): string[] {
    // The filter is probably unnecessary, but it could be useful if we delete repeating
    // sections?
    return Object.keys(this.repeatingSections).filter(
      (sectionName) => this.repeatingSections[sectionName],
    );
  }

  // Primarily used for Roll20 compatibility. Prefer getPropertyValues generally.
  public getAttrs(propertyNames: string[], callback: (attrs: Attrs) => void): void {
    callback(this.getPropertyValues(propertyNames));
  }

  public getSectionIDs(
    sectionName: RepeatingSectionName,
    callback: (repeatingSectionIds: string[]) => void,
  ): void {
    callback(this.getRepeatingSection(sectionName).getRowIds());
  }

  // Unlike getAttrs, this doesn't use a callback. Prefer using this for normal Typescript
  // usage, and use getAttrs for Roll20 compatibility.
  public getPropertyValues(propertyNames: readonly string[]): Attrs {
    const attrs: Attrs = {};
    for (const propertyName of propertyNames) {
      attrs[propertyName] = this.getPropertyValue(propertyName);
    }

    return attrs;
  }

  public getPropertyValue(propertyName: string): SimpleValue {
    if (propertyName.startsWith('repeating_')) {
      const { sectionName, rowId, rowPropertyName } = splitPropertyName(propertyName);
      if (rowPropertyName && rowId) {
        return this.getRepeatingSection(sectionName).getRowValue(rowId, rowPropertyName);
      } else {
        throw new Error(
          `Cannot retrieve property value with ambiguous definition: '${propertyName}'`,
        );
      }
    }
    return this.getProperty(propertyName).value;
  }

  public clickButton(buttonName: string) {
    this.getButton(buttonName).click();
  }

  // Note that we currently can't handle attribute removal like Roll20 does, just
  // attribute changes.
  // Note that *derived* attributes like `accuracy`, `hit_points`, and `armor_defense` can't be meaningfully set using this function. Direct changes to those properties will be immediately overwritten by automatic calculation. Instead, use modifiers to customize character statistics.
  public setProperties(attrs: Record<string, SimpleValue>): void {
    const isRootBatch = !globalBatchContext.isActive;
    if (isRootBatch) {
      globalBatchContext.isActive = true;
      globalBatchContext.queuedHandlers.clear();
    }

    try {
      for (const propertyName of Object.keys(attrs)) {
        if (propertyName.startsWith('repeating_')) {
          this.getRepeatingSection(propertyName).setProperty(propertyName, attrs[propertyName]);
        } else {
          this.getProperty(propertyName).set(attrs[propertyName]);
        }
      }
    } finally {
      if (isRootBatch) {
        globalBatchContext.isActive = false;

        while (globalBatchContext.queuedHandlers.size > 0) {
          const handlersToRun = Array.from(globalBatchContext.queuedHandlers.entries());
          globalBatchContext.queuedHandlers.clear();

          for (const [handler, { source, value }] of handlersToRun) {
            handler(source, value);
          }
        }
      }
    }
  }

  public generateRowId(): string {
    if (this.latestRowId === null) {
      this.latestRowId = -1;
    }
    this.latestRowId += 1;
    return `${this.latestRowId}`;
  }

  public getLatestRowId(): string {
    return `${this.latestRowId}`;
  }

  public getAllProperties(): Record<string, SimpleValue> {
    const allProperties: Record<string, SimpleValue> = {};

    // Basic properties
    for (const propertyName in this.properties) {
      const value = this.properties[propertyName].value;
      if (value !== undefined) {
        allProperties[propertyName] = value;
      }
    }

    // Repeating section properties
    for (const sectionName in this.repeatingSections) {
      const sectionProperties = this.repeatingSections[sectionName].getAllProperties();
      Object.assign(allProperties, sectionProperties);
    }

    return allProperties;
  }

  public copyStateFrom(source: CharacterSheet): void {
    this.latestRowId = source.latestRowId;

    for (const propertyName in source.properties) {
      const value = source.properties[propertyName].value;
      if (value !== undefined) {
        this.getProperty(propertyName).value = value;
      }
    }

    for (const sectionName in source.repeatingSections) {
      this.getRepeatingSection(sectionName).copyStateFrom(source.repeatingSections[sectionName]);
    }
  }
}
