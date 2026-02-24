import { prisma } from "../../config/prisma";

export const listCities = () => {
  return prisma.city.findMany({ orderBy: { name: "asc" } });
};

export const listPlaceTypes = () => {
  return prisma.placeType.findMany({ orderBy: { name: "asc" } });
};

export const listEventCategories = () => {
  return prisma.eventCategory.findMany({ orderBy: { name: "asc" } });
};

