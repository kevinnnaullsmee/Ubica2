import { DateTime } from "luxon";
import { prisma } from "../../config/prisma";
import { CreateEventDTO, UpdateEventDTO } from "./event.schema";
import { getPagination } from "../../shared/utils/pagination";

const toTime = (value: string) => new Date(`1970-01-01T${value}Z`);

const hasConflict = async (
  placeId: string,
  title: string,
  startTime: Date,
  endTime: Date | null,
  recurrenceWeekday?: number,
  specialDate?: string,
  excludeEventId?: string
) => {
  const baseWhere: any = {
    placeId,
    title,
    startTime,
    endTime,
    deletedAt: null,
  };

  if (excludeEventId) {
    baseWhere.id = { not: excludeEventId };
  }

  if (recurrenceWeekday !== undefined) {
    return prisma.event.findFirst({
      where: {
        ...baseWhere,
        recurrence: { is: { weekday: recurrenceWeekday } },
      },
      select: { id: true },
    });
  }

  if (specialDate) {
    return prisma.event.findFirst({
      where: {
        ...baseWhere,
        specialDates: {
          some: {
            eventDate: new Date(specialDate),
            dateType: "OCCURRENCE",
          },
        },
      },
      select: { id: true },
    });
  }

  return null;
};

export const createEvent = async (data: CreateEventDTO, userId: string, isAdmin: boolean) => {
  const place = await prisma.place.findUnique({ where: { id: data.placeId } });
  if (!place) throw new Error("Lugar no existe");
  if (!isAdmin && place.ownerUserId !== userId) throw new Error("No autorizado");

  const startTime = toTime(data.startTime);
  const endTime = data.endTime ? toTime(data.endTime) : null;

  if (data.recurrence?.weekday !== undefined) {
    const conflict = await hasConflict(
      data.placeId,
      data.title,
      startTime,
      endTime,
      data.recurrence.weekday,
      undefined
    );
    if (conflict) throw new Error("Conflicto: evento duplicado en el mismo dia");
  }

  if (data.specialDates && data.specialDates.length > 0) {
    for (const sd of data.specialDates) {
      if (sd.dateType === "EXCEPTION") continue;
      const conflict = await hasConflict(
        data.placeId,
        data.title,
        startTime,
        endTime,
        undefined,
        sd.eventDate
      );
      if (conflict) throw new Error("Conflicto: evento duplicado en la misma fecha");
    }
  }

  const createData: any = {
    placeId: data.placeId,
    categoryId: data.categoryId,
    title: data.title,
    description: data.description,
    dressCode: data.dressCode,
    minAge: data.minAge,
    currency: data.currency || "COP",
    priceFrom: data.priceFrom,
    priceTo: data.priceTo,
    startTime,
    endTime,
    status: data.status || "ACTIVE",
    recurrence: data.recurrence
      ? { create: { weekday: data.recurrence.weekday } }
      : undefined,
    specialDates: data.specialDates
      ? {
          create: data.specialDates.map((sd) => ({
            eventDate: new Date(sd.eventDate),
            dateType: sd.dateType || "OCCURRENCE",
            note: sd.note,
          })),
        }
      : undefined,
  };

  return prisma.event.create({
    data: createData,
  });
};

export const updateEvent = async (
  eventId: string,
  data: UpdateEventDTO,
  userId: string,
  isAdmin: boolean
) => {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: { place: true, recurrence: true },
  });
  if (!event) throw new Error("Evento no existe");
  if (!isAdmin && event.place.ownerUserId !== userId) throw new Error("No autorizado");

  const startTime = data.startTime ? toTime(data.startTime) : event.startTime;
  const endTime = data.endTime ? toTime(data.endTime) : event.endTime;
  const title = data.title || (event as any).title;

  if (data.recurrence?.weekday !== undefined) {
    const conflict = await hasConflict(
      event.placeId,
      title,
      startTime,
      endTime,
      data.recurrence.weekday,
      undefined,
      eventId
    );
    if (conflict) throw new Error("Conflicto: evento duplicado en el mismo dia");
  }

  if (data.specialDates && data.specialDates.length > 0) {
    for (const sd of data.specialDates) {
      if (sd.dateType === "EXCEPTION") continue;
      const conflict = await hasConflict(
        event.placeId,
        title,
        startTime,
        endTime,
        undefined,
        sd.eventDate,
        eventId
      );
      if (conflict) throw new Error("Conflicto: evento duplicado en la misma fecha");
    }
  }

  const updateData: any = {
    categoryId: data.categoryId,
    title: data.title,
    description: data.description,
    dressCode: data.dressCode,
    minAge: data.minAge,
    currency: data.currency,
    priceFrom: data.priceFrom,
    priceTo: data.priceTo,
    startTime: data.startTime ? startTime : undefined,
    endTime: data.endTime ? endTime : undefined,
    status: data.status,
    recurrence: data.recurrence
      ? { upsert: { create: { weekday: data.recurrence.weekday }, update: { weekday: data.recurrence.weekday } } }
      : undefined,
    specialDates: data.specialDates
      ? {
          deleteMany: {},
          create: data.specialDates.map((sd) => ({
            eventDate: new Date(sd.eventDate),
            dateType: sd.dateType || "OCCURRENCE",
            note: sd.note,
          })),
        }
      : undefined,
  };

  return prisma.event.update({
    where: { id: eventId },
    data: updateData,
  });
};

export const getEventById = (eventId: string) => {
  return prisma.event.findUnique({
    where: { id: eventId },
    include: {
      place: true,
      category: true,
      recurrence: true,
      specialDates: true,
    },
  });
};

const filterEventsByDate = (events: any[], date?: string, weekday?: number) => {
  if (!date && weekday === undefined) return events;
  const targetDate = date ? DateTime.fromISO(date) : null;
  const targetWeekday = weekday !== undefined ? weekday : (targetDate ? (targetDate.weekday === 7 ? 0 : targetDate.weekday) : undefined);

  return events.filter((event) => {
    const occurrences = event.specialDates || [];
    if (date) {
      const hasOccurrence = occurrences.some((sd: any) => sd.dateType === "OCCURRENCE" && DateTime.fromJSDate(sd.eventDate).toISODate() === targetDate!.toISODate());
      const hasException = occurrences.some((sd: any) => sd.dateType === "EXCEPTION" && DateTime.fromJSDate(sd.eventDate).toISODate() === targetDate!.toISODate());
      if (hasOccurrence) return true;
      if (hasException) return false;
      return event.recurrence && event.recurrence.weekday === targetWeekday;
    }

    if (weekday !== undefined) {
      const hasOccurrenceOnWeekday = occurrences.some((sd: any) => {
        if (sd.dateType !== "OCCURRENCE") return false;
        const wd = DateTime.fromJSDate(sd.eventDate).weekday;
        const wk = wd === 7 ? 0 : wd;
        return wk === weekday;
      });
      if (hasOccurrenceOnWeekday) return true;
      return event.recurrence && event.recurrence.weekday === weekday;
    }

    return false;
  });
};

export const listEventsByPlace = async (placeId: string, query: any) => {
  const page = Number(query.page) || 1;
  const pageSize = Number(query.pageSize) || 10;
  const { skip, take } = getPagination(page, pageSize);

  const events = await prisma.event.findMany({
    where: { placeId, deletedAt: null },
    include: { recurrence: true, specialDates: true, category: true, place: true },
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });

  const weekday = query.weekday !== undefined ? Number(query.weekday) : undefined;
  const date = query.date as string | undefined;
  const filtered = filterEventsByDate(events, date, weekday);

  return { page, pageSize, total: filtered.length, items: filtered };
};

export const listAgenda = async (query: any) => {
  const page = Number(query.page) || 1;
  const pageSize = Number(query.pageSize) || 10;
  const { skip, take } = getPagination(page, pageSize);

  const cityId = query.cityId as string | undefined;
  const weekday = query.weekday !== undefined ? Number(query.weekday) : undefined;
  const date = query.date as string | undefined;

  const where: any = { deletedAt: null, place: { status: "PUBLISHED" } };
  if (cityId) where.place = { ...where.place, cityId };

  const events = await prisma.event.findMany({
    where,
    include: { recurrence: true, specialDates: true, category: true, place: { include: { city: true } } },
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });

  const filtered = filterEventsByDate(events, date, weekday);
  return { page, pageSize, total: filtered.length, items: filtered };
};

